import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import { resolveAiTextCompletionProvider } from '#services/ai/resolve_ai_text_provider'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { EntitlementsService } from '#services/entitlements_service'
import { ExerciseAccessService } from '#services/exercise_access_service'
import { NotificationService } from '#services/notification_service'
import { TeamNotificationsService } from '#services/team_notifications_service'
import { reportError } from '#services/error_tracking_service'
import {
  exerciceResultStatusValues,
  QUALITATIVE_ANALYSIS_STATUSES,
  type QualitativeAnalysisStatus,
} from '#shared/constants/exercises'
import { buildEmployeeAiProfile, pseudonymizeForAi } from '#shared/helpers/ai/exercise_profile'
import { withoutTargetActions } from '#shared/helpers/exercise/target_actions'
import { buildQualitativePromptForExerciseType } from '#shared/helpers/ai/prompts/exercises/index'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import { randomUUID } from 'node:crypto'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import { exponentialBackoff, fixedBackoff, Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import { DateTime } from 'luxon'

export interface AnalyzeExerciseQualitativePayload {
  exerciseResultId: number
  /**
   * Demande d'analyse que ce job traite (#171), posée par `requestQualitativeAnalysis`.
   * Absente pour les jobs enfilés avant son introduction.
   */
  requestId?: string
}

/** Nombre de nouveaux essais après le premier échec du fournisseur IA (#171). */
export const ANALYSIS_MAX_RETRIES = 2

/**
 * Délai progressif entre deux essais (#171) : ~30 s puis ~1 min (avec gigue),
 * plafonné à 5 min. En test, 1 ms : le driver `sync` attend réellement le
 * délai dans le process.
 */
export function analysisRetryBackoff(inTest: boolean = app.inTest) {
  return inTest ? fixedBackoff('1ms') : exponentialBackoff({ baseDelay: '30s', maxDelay: '5m' })
}

/**
 * Ouvre une nouvelle demande d'analyse (#171) : statut `pending` et nouvel
 * identifiant de demande sur la ligne, puis renvoie le payload à enfiler. Un
 * job plus ancien encore en cours d'essais est alors dépassé : il ne touche plus
 * ni au texte ni au statut.
 */
export async function requestQualitativeAnalysis(
  exerciseResultId: number
): Promise<AnalyzeExerciseQualitativePayload> {
  const requestId = randomUUID()
  await ExerciseResult.query().where('id', exerciseResultId).update({
    qualitative_analysis_status: QUALITATIVE_ANALYSIS_STATUSES.PENDING,
    qualitative_analysis_request_id: requestId,
  })
  return { exerciseResultId, requestId }
}

/**
 * Ouvre une demande seulement si la ligne est encore au statut attendu (#225) :
 * de deux lancements simultanés, un seul obtient un payload, l'autre `null`.
 */
export async function claimQualitativeAnalysis(
  exerciseResultId: number,
  expectedStatus: QualitativeAnalysisStatus,
  { countRetry }: { countRetry: boolean }
): Promise<AnalyzeExerciseQualitativePayload | null> {
  const requestId = randomUUID()
  const [claimed] = await ExerciseResult.query()
    .where('id', exerciseResultId)
    .where('qualitative_analysis_status', expectedStatus)
    .update({
      qualitative_analysis_status: QUALITATIVE_ANALYSIS_STATUSES.PENDING,
      qualitative_analysis_request_id: requestId,
      ...(countRetry && {
        qualitative_analysis_retry_count: db.raw('qualitative_analysis_retry_count + 1'),
      }),
    })
  return claimed ? { exerciseResultId, requestId } : null
}

/**
 * Analyse due sans fournisseur IA configuré (#225) : aucun job, statut
 * `unavailable` (`done` si une analyse toujours valable est enregistrée). La
 * demande en cours est effacée : un job plus ancien n'écrit plus rien.
 */
export async function markAnalysisUnavailable(exerciseResultId: number): Promise<void> {
  await ExerciseResult.query()
    .where('id', exerciseResultId)
    .update({
      qualitative_analysis_status: db.raw(
        'CASE WHEN qualitative_analysis IS NULL THEN ? ELSE ? END',
        [QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE, QUALITATIVE_ANALYSIS_STATUSES.DONE]
      ),
      qualitative_analysis_request_id: null,
    })
}

/** Vrai si une demande plus récente a remplacé celle de ce job. */
function isSuperseded(result: ExerciseResult, requestId: string | undefined): boolean {
  return requestId !== undefined && result.qualitativeAnalysisRequestId !== requestId
}

export default class AnalyzeExerciseQualitativeJob extends Job<AnalyzeExerciseQualitativePayload> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.ai,
    retry: { maxRetries: ANALYSIS_MAX_RETRIES, backoff: analysisRetryBackoff() },
  }

  async execute() {
    const { exerciseResultId } = this.payload
    const result = await ExerciseResult.find(exerciseResultId)

    if (!result) {
      logger.warn('AnalyzeExerciseQualitativeJob: exercise_result introuvable', {
        exerciseResultId,
      })
      return
    }

    if (isSuperseded(result, this.payload.requestId)) {
      logger.info({ exerciseResultId }, 'AnalyzeExerciseQualitativeJob: ignoré (demande remplacée)')
      return
    }

    if (result.status !== exerciceResultStatusValues.COMPLETED) {
      logger.warn('AnalyzeExerciseQualitativeJob: ignoré (exercice non terminé)', {
        exerciseResultId,
        status: result.status,
      })
      await settleSkipped(result)
      return
    }

    const employee = await Employee.query()
      .where('id', result.employeeId)
      .preload('experiences')
      .preload('educations')
      .preload('skills', (q) => q.pivotColumns(['level']))
      .first()

    if (!employee) {
      logger.warn('AnalyzeExerciseQualitativeJob: employee introuvable', {
        exerciseResultId,
        employeeId: result.employeeId,
      })
      await settleSkipped(result)
      return
    }

    // Droit B2C revérifié à l'exécution (#100) : forfait remboursé ou analyse
    // gratuite déjà consommée entre la mise en file et le traitement.
    const access = new ExerciseAccessService(
      new EntitlementsService(new CandidateNotificationsService(new NotificationService()))
    )
    const allowed = await access.shouldRunAiAnalysis(
      employee,
      result.type,
      // Marqueur, pas le texte (#168) : le texte est effacé quand les réponses
      // changent, sans rouvrir l'analyse gratuite.
      Boolean(result.analyzedAt)
    )
    if (!allowed) {
      logger.warn(
        { exerciseResultId, employeeId: employee.id },
        'AnalyzeExerciseQualitativeJob: ignoré (analyse non autorisée)'
      )
      await settleSkipped(result)
      return
    }

    // Fournisseur retiré après la mise en file (#225) : ni texte, ni échec, ni
    // notification ; l'analyse pourra être lancée une fois un fournisseur configuré.
    const provider = resolveAiTextCompletionProvider()
    if (!provider) {
      logger.info(
        { exerciseResultId },
        'AnalyzeExerciseQualitativeJob: ignoré (aucun fournisseur IA configuré)'
      )
      await markAnalysisUnavailable(result.id)
      return
    }

    // Données pseudonymisées avant envoi au fournisseur IA (RGPD, docs/RGPD.md) :
    // ni nom ni e-mail du candidat dans le prompt, y compris dans le texte libre.
    const identity = { name: employee.name, email: employee.email }
    const prompt = buildQualitativePromptForExerciseType(result.type, {
      profile: pseudonymizeForAi(buildEmployeeAiProfile(employee as any), identity),
      // Le plan d'action du ciblage n'est jamais envoyé à l'IA (#236).
      exerciseData: pseudonymizeForAi(withoutTargetActions(result.data), identity),
    })

    if (result.qualitativeAnalysisStatus !== QUALITATIVE_ANALYSIS_STATUSES.PENDING) {
      result.qualitativeAnalysisStatus = QUALITATIVE_ANALYSIS_STATUSES.PENDING
      await result.save()
    }

    // Un échec du fournisseur est relancé (#171) : le job échoue, la queue
    // réessaie avec un délai progressif, puis `failed()` pose le statut
    // `failed` au dernier essai. Aucun texte d'erreur dans `qualitativeAnalysis` :
    // il serait affiché comme une analyse et bloquerait la relance au
    // déverrouillage (`whereNull`).
    let text: string
    try {
      text = await provider.completeText(prompt)
    } catch (error) {
      logger.warn(
        { err: error, exerciseResultId, attempt: this.context.attempt },
        'AnalyzeExerciseQualitativeJob: échec IA, nouvel essai si possible'
      )
      throw error
    }

    // Réponse vide (#168) : un échec comme un autre, relancé par la queue (#171) ;
    // ni texte vide ni marqueur `analyzedAt`.
    if (!text.trim()) {
      throw new Error('Réponse IA vide')
    }

    // Une demande plus récente a pu arriver pendant l'appel IA : son job
    // écrira sa propre analyse.
    await result.refresh()
    if (isSuperseded(result, this.payload.requestId)) {
      logger.info(
        { exerciseResultId },
        'AnalyzeExerciseQualitativeJob: analyse écartée (demande remplacée)'
      )
      return
    }

    result.qualitativeAnalysis = text
    result.analyzedAt = DateTime.now()
    result.qualitativeAnalysisStatus = QUALITATIVE_ANALYSIS_STATUSES.DONE
    await result.save()

    // Les notifications sont hors du `try` : leur échec ne doit pas écraser
    // une analyse valide déjà enregistrée.
    try {
      const notifService = new NotificationService()
      await new TeamNotificationsService(notifService).analysisReady(employee, result)
      // Candidat prévenu seulement s'il peut lire l'analyse (étape ouverte ou forfait, #221).
      if (await access.canReadAnalysis(employee, result.type)) {
        await new CandidateNotificationsService(notifService).aiAnalysisReady(employee, result)
      }
    } catch (error) {
      logger.error(
        { err: error, exerciseResultId },
        'AnalyzeExerciseQualitativeJob: notification impossible'
      )
    }

    logger.info({ exerciseResultId }, 'AnalyzeExerciseQualitativeJob: terminé')
  }

  /**
   * Essais épuisés (#171) : statut `failed` (relance manuelle par le
   * conseiller ou le candidat) et envoi au suivi des erreurs. On transmet l'erreur
   * d'origine — le même objet que `watchQueueFailures`, que Sentry ne capture
   * qu'une fois — avec l'id du résultat seulement (ni nom ni payload).
   */
  async failed(error: Error) {
    const cause = error.cause ?? error
    const { exerciseResultId, requestId } = this.payload
    try {
      // Seulement la demande que ce job traitait, toujours en cours : une
      // analyse précédente éventuelle reste affichée, et un job plus ancien
      // n'écrase pas le `pending` d'une demande plus récente.
      const query = ExerciseResult.query()
        .where('id', exerciseResultId)
        .where('qualitative_analysis_status', QUALITATIVE_ANALYSIS_STATUSES.PENDING)
      if (requestId) query.where('qualitative_analysis_request_id', requestId)
      await query.update({ qualitative_analysis_status: QUALITATIVE_ANALYSIS_STATUSES.FAILED })
    } catch (updateError) {
      logger.error(
        { err: updateError, exerciseResultId },
        'AnalyzeExerciseQualitativeJob: statut `failed` non enregistré'
      )
    }
    reportError(cause, {
      tags: { queue: QUEUE_NAMES.ai, job: 'AnalyzeExerciseQualitativeJob' },
      extra: { exerciseResultId },
    })
    logger.error({ err: cause, exerciseResultId }, 'AnalyzeExerciseQualitativeJob: échec définitif')
  }
}

/**
 * Analyse non lancée à l'exécution (brouillon, droit B2C retiré) : on ne laisse
 * pas un `pending` posé au `dispatch` en suspens.
 */
async function settleSkipped(result: ExerciseResult): Promise<void> {
  if (result.qualitativeAnalysisStatus !== QUALITATIVE_ANALYSIS_STATUSES.PENDING) return
  result.qualitativeAnalysisStatus = result.qualitativeAnalysis
    ? QUALITATIVE_ANALYSIS_STATUSES.DONE
    : null
  await result.save()
}
