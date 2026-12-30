import { isDeepStrictEqual } from 'node:util'
import AnalyzeExerciseQualitativeJob, {
  type AnalyzeExerciseQualitativePayload,
  claimQualitativeAnalysis,
  markAnalysisUnavailable,
  requestQualitativeAnalysis,
} from '#jobs/analyze_exercise_qualitative_job'
import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  ExerciseAlreadyCompletedError,
  ExerciseResultNotFoundError,
  QualitativeAnalysisInProgressError,
  QualitativeAnalysisNotRetryableError,
  QualitativeAnalysisUnavailableError,
  TargetNotFoundError,
} from '#exceptions/exercise_result_errors'
import { mapEmployee } from '#mappers/employee_mapper'
import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import type User from '#models/user'
import { isAiAnalysisConfigured } from '#services/ai/resolve_ai_text_provider'
import { ExerciseAccessService } from '#services/exercise_access_service'
import { NotesService } from '#services/notes_service'
import { SupportPlanCompletionService } from '#services/support_plan_completion_service'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { NotificationService } from '#services/notification_service'
import { TeamNotificationsService } from '#services/team_notifications_service'
import {
  CANDIDATE_ANALYSIS_MAX_RETRIES,
  EXERCICE_RESULTS_TYPES,
  EXERCISE_DRAFT_ORIGINS,
  exerciceResultStatusValues,
  exerciceResultTypesValues,
  type ExerciseDraftOrigin,
  QUALITATIVE_ANALYSIS_STATUSES,
} from '#shared/constants/exercises'
import {
  keepTargetActions,
  replaceTargetActions,
  withoutTargetActions,
} from '#shared/helpers/exercise/target_actions'
import { getExerciseProgress } from '#shared/helpers/exercise_progress'
import type { ExerciseSavedState } from '#shared/types/exercise/access'
import type { ExerciseAnalysisView } from '#shared/types/exercise/analysis'
import type { SavedExerciseResult } from '#shared/types/exercise/saved_result'
import type { TargetAction } from '#shared/types/exercise/tool'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import { forNoKeyUpdate } from '#utils/row_lock'
import { inject } from '@adonisjs/core'
import env from '#start/env'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/** Réponses sans le plan d'action du ciblage (#236), qui ne s'écrit que par `updateTargetActions`. */
function answersOnly<T>(type: string, data: T): T {
  return type === EXERCICE_RESULTS_TYPES.TARGETING ? withoutTargetActions(data) : data
}

/**
 * Le driver `sync` exécute le job dans le processus de la requête.
 * Hors tests, on ne l'attend pas : l'enregistrement répond tout de suite
 * et l'analyse continue dans le process (déploiement sans worker).
 * En test, on l'attend pour rester dans la transaction globale.
 * Le driver `database` ne fait qu'insérer le job : l'attente est courte.
 */
export function awaitsQualitativeAnalysisInline(
  driver: 'database' | 'sync' = env.get('QUEUE_DRIVER'),
  inTest: boolean = app.inTest
): boolean {
  return driver !== 'sync' || inTest
}

type SaveResultInput = {
  employeeId: number
  type: ExerciseResult['type']
  status: ExerciseResult['status']
  date?: string
  duration?: number
  data: Record<string, unknown>
  plan: Array<{ id: number; completed: boolean; lastUpdated?: string }>
}

type SaveDraftInput = {
  employeeId: number
  type: ExerciseResult['type']
  data: Record<string, unknown>
  /** Ouvre une nouvelle tentative si l'exercice est déjà terminé (#217). */
  newAttempt?: boolean
}

@inject()
export class ExerciseResultsService {
  private readonly planCompletion = new SupportPlanCompletionService()
  private readonly notes = new NotesService()

  /**
   * L'accès aux exercices (plan B2B / forfait B2C) vit dans
   * `ExerciseAccessService` (#100) ; ce service ne décide que de l'analyse IA.
   */
  constructor(private access: ExerciseAccessService) {}

  /**
   * Réinitialise un exercice : supprime les résultats et brouillons du type
   * donné pour ce candidat (les notes liées partent en cascade, sauf les notes
   * privées des autres membres, détachées — #230), qui peut alors le refaire. Les
   * étapes du plan qui portent cet exercice sont recalculées dans la même
   * transaction (#219).
   */
  public async resetForEmployee(user: User, employeeId: number, type: string): Promise<void> {
    const employee = await this.findTeamEmployee(user, employeeId)
    if (!employee) throw new EmployeeNotFoundError()
    const normalized = exerciceResultTypesValues.find((value) => value === type.toLowerCase())
    if (!normalized) throw new ExerciseResultNotFoundError()

    await db.transaction(async (trx) => {
      await this.lockEmployee(employee.id, trx)
      const results = await ExerciseResult.query({ client: trx })
        .select('id')
        .where('employeeId', employee.id)
        .where('type', normalized)
      if (results.length === 0) throw new ExerciseResultNotFoundError()
      const exerciseResultIds = results.map(({ id }) => id)
      await this.notes.detachPrivateNotesOfOthers(user, exerciseResultIds, trx)
      await ExerciseResult.query({ client: trx }).whereIn('id', exerciseResultIds).delete()
      await this.planCompletion.recomputeForExercise(employee.id, normalized, trx)
    })
  }

  /** Candidat du périmètre de l'utilisateur (`teamEmployeeScope`), ou `null`. */
  public async findTeamEmployee(user: User, employeeId: number): Promise<Employee | null> {
    return Employee.query().where('id', employeeId).where(teamEmployeeScope(user)).first()
  }

  /** Même lecture pour une page : hors périmètre, une vraie page 404 (#230). */
  public async findTeamEmployeeOrFail(user: User, employeeId: number): Promise<Employee> {
    return Employee.query().where('id', employeeId).where(teamEmployeeScope(user)).firstOrFail()
  }

  /**
   * Dernier résultat (brouillon ou terminé) d'un type pour un candidat, ou
   * `null` (type inconnu compris). C'est la ligne affichée sur la page de
   * résultat du conseiller et celle que la relance d'analyse vise (#171).
   */
  public async findLatestResult(employeeId: number, type: string): Promise<ExerciseResult | null> {
    const normalized = type.toLowerCase()
    if (!(exerciceResultTypesValues as readonly string[]).includes(normalized)) return null
    return ExerciseResult.query()
      .where('employeeId', employeeId)
      .where('type', normalized)
      .orderBy('date', 'desc')
      .orderBy('updatedAt', 'desc')
      .first()
  }

  /**
   * Statut d'analyse montré à l'écran (#171) : seulement pour un résultat
   * terminé, le seul que l'on peut analyser ou relancer.
   */
  public analysisStatusForDisplay(
    result: ExerciseResult
  ): ExerciseResult['qualitativeAnalysisStatus'] {
    return result.status === exerciceResultStatusValues.COMPLETED
      ? result.qualitativeAnalysisStatus
      : null
  }

  /**
   * Lancement manuel d'une analyse en échec ou indisponible par le conseiller
   * (#171, #225), depuis la page de résultat : vise la même ligne que la page
   * (`findLatestResult`). Ni compté ni plafonné.
   */
  public async retryFailedAnalysis(user: User, employeeId: number, type: string): Promise<void> {
    const employee = await this.findTeamEmployee(user, employeeId)
    if (!employee) throw new EmployeeNotFoundError()
    await this.launchAnalysis(employee, type, { byCandidate: false })
  }

  /**
   * Lancement par le candidat, sur sa propre fiche (#225) : mêmes règles, plus la
   * lecture de l'analyse (étape ouverte ou exercice accessible) et le plafond
   * `CANDIDATE_ANALYSIS_MAX_RETRIES` après un échec.
   */
  public async retryAnalysisForCandidate(employee: Employee, type: string): Promise<void> {
    await this.launchAnalysis(employee, type, { byCandidate: true })
  }

  /** État de l'analyse pour la page de résultat du conseiller (#225). */
  public async analysisViewForTeam(
    employee: Employee,
    result: ExerciseResult
  ): Promise<ExerciseAnalysisView | null> {
    return this.analysisView(employee, result, false)
  }

  /**
   * État de l'analyse pour la page d'exercice du candidat (#225) : rien sans droit
   * à cette analyse, ni quand une analyse valable est déjà affichée.
   */
  public async analysisViewForCandidate(
    employee: Employee,
    type: string
  ): Promise<ExerciseAnalysisView | null> {
    const result = await this.findLatestResult(employee.id, type)
    if (!result || result.qualitativeAnalysis) return null
    if (!(await this.mayAnalyze(employee, result, true))) return null
    return this.analysisView(employee, result, true)
  }

  private async analysisView(
    employee: Employee,
    result: ExerciseResult,
    byCandidate: boolean
  ): Promise<ExerciseAnalysisView | null> {
    const status = this.analysisStatusForDisplay(result)
    if (!status || status === QUALITATIVE_ANALYSIS_STATUSES.DONE) return null
    if (status === QUALITATIVE_ANALYSIS_STATUSES.PENDING) return { status, canLaunch: false }
    // Sans fournisseur, relancer ne mènerait à rien : l'échec passé n'est pas montré.
    if (!isAiAnalysisConfigured()) {
      return { status: QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE, canLaunch: false }
    }
    const canLaunch =
      !(byCandidate && retriesExhausted(result)) &&
      (await this.mayAnalyze(employee, result, byCandidate))
    return { status, canLaunch }
  }

  /**
   * Droit à l'analyse : politique B2C « une analyse », jugée sur le marqueur
   * `analyzedAt` (#168) et non sur le texte. Le job revérifie à l'exécution.
   */
  private async mayAnalyze(
    employee: Employee,
    result: ExerciseResult,
    byCandidate: boolean
  ): Promise<boolean> {
    if (byCandidate && !(await this.access.canReadAnalysis(employee, result.type))) return false
    return this.access.shouldRunAiAnalysis(employee, result.type, Boolean(result.analyzedAt))
  }

  private async launchAnalysis(
    employee: Employee,
    type: string,
    { byCandidate }: { byCandidate: boolean }
  ): Promise<void> {
    const result = await this.findLatestResult(employee.id, type)
    if (!result) throw new ExerciseResultNotFoundError()
    if (!(await this.mayAnalyze(employee, result, byCandidate))) {
      throw new QualitativeAnalysisNotRetryableError()
    }
    const status = this.analysisStatusForDisplay(result)
    if (status === QUALITATIVE_ANALYSIS_STATUSES.PENDING) {
      throw new QualitativeAnalysisInProgressError()
    }
    if (
      status !== QUALITATIVE_ANALYSIS_STATUSES.FAILED &&
      status !== QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE
    ) {
      throw new QualitativeAnalysisNotRetryableError()
    }
    if (!isAiAnalysisConfigured()) throw new QualitativeAnalysisUnavailableError()
    if (byCandidate && retriesExhausted(result)) {
      throw new QualitativeAnalysisNotRetryableError(
        'Vous avez atteint le nombre maximal de relances pour cette analyse.'
      )
    }

    // Double clic (#225) : une seule requête fait passer la ligne à `pending`.
    const payload = await claimQualitativeAnalysis(result.id, status, {
      countRetry: byCandidate && status === QUALITATIVE_ANALYSIS_STATUSES.FAILED,
    })
    if (!payload) throw new QualitativeAnalysisInProgressError()
    await this.dispatchAnalysis(payload)
  }

  /**
   * Ouvre une demande d'analyse (`pending`, nouvel identifiant de demande) puis
   * enfile le job (#171). Sans fournisseur IA configuré, aucun job : l'analyse est
   * marquée indisponible (#225). Renvoie `true` si le job est enfilé.
   */
  private async queueQualitativeAnalysis(exerciseResultId: number): Promise<boolean> {
    if (!isAiAnalysisConfigured()) {
      await markAnalysisUnavailable(exerciseResultId)
      return false
    }
    await this.dispatchAnalysis(await requestQualitativeAnalysis(exerciseResultId))
    return true
  }

  /**
   * Enfile le job. Avec le driver `sync` hors test, il tourne en arrière-plan
   * (cf. `awaitsQualitativeAnalysisInline`).
   */
  private async dispatchAnalysis(payload: AnalyzeExerciseQualitativePayload): Promise<void> {
    const analysis = AnalyzeExerciseQualitativeJob.dispatch(payload).toQueue(QUEUE_NAMES.ai)
    if (awaitsQualitativeAnalysisInline()) {
      await analysis
    } else {
      void Promise.resolve(analysis).catch((error: unknown) => {
        logger.error(
          {
            exerciseResultId: payload.exerciseResultId,
            message: error instanceof Error ? error.message : String(error),
          },
          'Analyse qualitative : lancement en arrière-plan échoué'
        )
      })
    }
  }

  /**
   * Réponses reprises à l'ouverture d'un exercice, côté candidat comme conseiller
   * (#217) : le brouillon en cours, sinon la nouvelle tentative commencée après un
   * résultat terminé, sinon ce résultat (ouvert à l'étape 2 : les outils attendent
   * `step` dans leurs données), sinon rien.
   */
  public async findSavedState(
    employeeId: number,
    type: ExerciseResult['type']
  ): Promise<ExerciseSavedState> {
    const rows = await ExerciseResult.query()
      .where('employeeId', employeeId)
      .andWhere('type', type)
      .orderBy('date', 'desc')
      .orderBy('updatedAt', 'desc')

    const draft = rows.find((row) => row.status === exerciceResultStatusValues.DRAFT)
    if (draft) {
      return savedState(draft, EXERCISE_DRAFT_ORIGINS.DRAFT, draft.data ?? {}, draft.updatedAt)
    }

    const completed = rows.find((row) => row.status === exerciceResultStatusValues.COMPLETED)
    if (!completed) return { initialDraft: null, exerciseProgressPercent: 0 }

    return completed.attemptData
      ? savedState(
          completed,
          EXERCISE_DRAFT_ORIGINS.ATTEMPT,
          completed.attemptData,
          completed.attemptUpdatedAt
        )
      : savedState(
          completed,
          EXERCISE_DRAFT_ORIGINS.COMPLETED,
          { ...answersOnly(type, completed.data ?? {}), step: 2 },
          completed.updatedAt
        )
  }

  public async saveResult(input: SaveResultInput): Promise<SavedExerciseResult> {
    const progressPercent = getExerciseProgress(String(input.type), input.data ?? {}, input.status)

    // Résultat et étapes du plan recalculées en une transaction (#173) : jamais un
    // résultat enregistré sans ses étapes à jour. Analyse IA et notification après le commit.
    const { employee, resultRow, hadAnalysis } = await db.transaction(async (trx) => {
      // Verrou de la fiche, même s'il n'existe encore aucun résultat : deux
      // « Terminer » simultanés, ou un enregistrement automatique (`saveDraft`)
      // qui croise « Terminer », s'exécutent l'un après l'autre.
      const locked = await this.lockEmployee(input.employeeId, trx)
      const existing = await ExerciseResult.query({ client: trx })
        .where('employeeId', locked.id)
        .andWhere('type', input.type)
        .first()

      // Politique B2C (#100) : un exercice gratuit n'est analysé qu'une fois.
      // Le marqueur `analyzedAt` (#168) survit à l'effacement du texte ci-dessous.
      const analyzed = Boolean(existing?.analyzedAt)

      // `qualitativeAnalysis` ne vient jamais du client (#168) : seul
      // `AnalyzeExerciseQualitativeJob` écrit l'analyse.
      let row: ExerciseResult
      if (existing) {
        existing.merge({
          status: input.status,
          date: input.date ? DateTime.fromISO(input.date) : existing.date,
          duration: input.duration ?? existing.duration,
          progressPercent,
          // Plan d'action conservé d'un ciblage à l'autre (#236).
          data:
            input.type === EXERCICE_RESULTS_TYPES.TARGETING
              ? keepTargetActions(input.data, existing.data)
              : input.data,
          // La tentative validée devient le résultat (#217).
          attemptData: null,
          attemptUpdatedAt: null,
        })
        // Réponses modifiées : l'analyse décrivait les anciennes, elle est
        // effacée (relancée ci-dessous si la politique IA le permet).
        const previousAnswers = answersOnly(input.type, existing.$original.data ?? {})
        if (!isDeepStrictEqual(previousAnswers, answersOnly(input.type, input.data ?? {}))) {
          existing.qualitativeAnalysis = null
          existing.qualitativeAnalysisRetryCount = 0
        }
        await existing.useTransaction(trx).save()
        row = existing
      } else {
        row = await ExerciseResult.create(
          {
            employeeId: locked.id,
            type: input.type,
            status: input.status,
            date: input.date ? DateTime.fromISO(input.date) : null,
            duration: input.duration ?? null,
            progressPercent,
            data: answersOnly(input.type, input.data),
          },
          { client: trx }
        )
      }

      // Jamais depuis `input.plan` : ce drapeau vient du client.
      await this.planCompletion.recomputeForExercise(locked.id, input.type, trx)
      return { employee: locked, resultRow: row, hadAnalysis: analyzed }
    })

    let analysisQueued = false
    if (resultRow.status === exerciceResultStatusValues.COMPLETED) {
      analysisQueued =
        (await this.access.shouldRunAiAnalysis(employee, input.type, hadAnalysis)) &&
        (await this.queueQualitativeAnalysis(resultRow.id))

      await new TeamNotificationsService(new NotificationService()).exerciseCompleted(
        employee,
        input.type
      )
    }

    const loaded = await Employee.query()
      .where('id', employee.id)
      .preload('experiences')
      .preload('educations')
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))
      .firstOrFail()

    return { employee: mapEmployee(loaded), analysisQueued }
  }

  /**
   * Saves or updates a draft for a given employee + exercise type.
   * Uses the same ExerciseResult table with status = "draft".
   * When the exercise is completed, saveResult will overwrite this record.
   * Exercice déjà terminé : écrit dans `attemptData` de la même ligne (#217).
   * Une analyse IA existante n'est jamais effacée : sinon un retour
   * completed → draft rouvrirait le droit à une analyse gratuite (B2C, #100).
   */
  public async saveDraft(input: SaveDraftInput): Promise<void> {
    const progressPercent = getExerciseProgress(
      String(input.type),
      input.data ?? {},
      exerciceResultStatusValues.DRAFT
    )
    const data = answersOnly(input.type, input.data)

    // Sous le verrou de la fiche, comme `saveResult` (#173) : deux brouillons
    // simultanés ne créent qu'une ligne, et un brouillon lu avant un « Terminer »
    // concurrent ne repasse jamais le résultat terminé en brouillon.
    await db.transaction(async (trx) => {
      const employee = await this.lockEmployee(input.employeeId, trx)

      const latest = await ExerciseResult.query({ client: trx })
        .where('employeeId', employee.id)
        .andWhere('type', input.type)
        .orderBy('updatedAt', 'desc')
        .orderBy('id', 'desc')

      const fields = {
        status: exerciceResultStatusValues.DRAFT,
        date: null,
        duration: null,
        progressPercent,
        data,
      }
      // Brouillon en cours : mis à jour (cas le plus fréquent).
      const draft = latest.find((r) => r.status === exerciceResultStatusValues.DRAFT)
      if (draft) {
        draft.merge(fields)
        await draft.useTransaction(trx).save()
        return
      }

      // Un résultat terminé n'est jamais rétrogradé en brouillon : la nouvelle
      // tentative s'écrit à part (#217). Sans tentative ouverte ni demandée (ex.
      // enregistrement automatique arrivé après « Terminer »), refus explicite.
      const completed = latest.find((r) => r.status === exerciceResultStatusValues.COMPLETED)
      if (completed) {
        if (!completed.attemptData && !input.newAttempt) throw new ExerciseAlreadyCompletedError()
        // `update` de requête : `updatedAt` reste la date du résultat terminé.
        await ExerciseResult.query({ client: trx })
          .where('id', completed.id)
          .update({
            attemptData: JSON.stringify(data),
            attemptUpdatedAt: DateTime.now().toSQL(),
          })
        return
      }

      await ExerciseResult.create(
        { employeeId: employee.id, type: input.type, ...fields, qualitativeAnalysis: null },
        { client: trx }
      )
    })
  }

  /** Dernier résultat terminé du candidat (#236) ; type inconnu, brouillon ou rien → 404. */
  public async findCompletedResultOrFail(
    employeeId: number,
    type: string
  ): Promise<ExerciseResult> {
    return ExerciseResult.query()
      .where('employeeId', employeeId)
      .where('type', type)
      .where('status', exerciceResultStatusValues.COMPLETED)
      .orderBy('date', 'desc')
      .orderBy('updatedAt', 'desc')
      .firstOrFail()
  }

  /**
   * Remplace les actions d'une cible du ciblage terminé (#236). Seul `data`
   * change, par `update` de requête : ni analyse IA relancée ou effacée, ni
   * notification, ni date, et une tentative en cours reste intacte.
   */
  public async updateTargetActions(input: {
    employeeId: number
    target: string
    actions: TargetAction[]
  }): Promise<void> {
    await db.transaction(async (trx) => {
      const employee = await this.lockEmployee(input.employeeId, trx)
      const result = await ExerciseResult.query({ client: trx })
        .where('employeeId', employee.id)
        .where('type', EXERCICE_RESULTS_TYPES.TARGETING)
        .where('status', exerciceResultStatusValues.COMPLETED)
        .orderBy('date', 'desc')
        .orderBy('updatedAt', 'desc')
        .first()
      if (!result) throw new ExerciseResultNotFoundError()

      const data = replaceTargetActions(result.data ?? {}, input.target, input.actions)
      if (!data) throw new TargetNotFoundError()
      await ExerciseResult.query({ client: trx })
        .where('id', result.id)
        .update({ data: JSON.stringify(data) })
    })
  }

  /** Fiche verrouillée (`FOR NO KEY UPDATE`) jusqu'à la fin de `trx` : sérialise les écritures d'exercice d'un candidat. */
  private async lockEmployee(
    employeeId: number,
    trx: TransactionClientContract
  ): Promise<Employee> {
    return forNoKeyUpdate(Employee.query({ client: trx }).where('id', employeeId)).firstOrFail()
  }
}

/** Plus de relance possible par le candidat ; un premier lancement (`unavailable`) n'est pas compté. */
function retriesExhausted(result: ExerciseResult): boolean {
  return (
    result.qualitativeAnalysisStatus === QUALITATIVE_ANALYSIS_STATUSES.FAILED &&
    result.qualitativeAnalysisRetryCount >= CANDIDATE_ANALYSIS_MAX_RETRIES
  )
}

function savedState(
  row: ExerciseResult,
  origin: ExerciseDraftOrigin,
  data: Record<string, unknown>,
  lastUpdated: DateTime | null
): ExerciseSavedState {
  const status =
    origin === EXERCISE_DRAFT_ORIGINS.COMPLETED
      ? exerciceResultStatusValues.COMPLETED
      : exerciceResultStatusValues.DRAFT
  return {
    initialDraft: {
      employeeId: row.employeeId,
      type: row.type,
      lastUpdated: lastUpdated?.toISO() || new Date().toISOString(),
      origin,
      data,
    },
    exerciseProgressPercent: getExerciseProgress(String(row.type), data, status),
  }
}
