import { isDeepStrictEqual } from 'node:util'
import type { EmployeeDto } from '#dtos/employee_dto'
import AnalyzeExerciseQualitativeJob, {
  requestQualitativeAnalysis,
} from '#jobs/analyze_exercise_qualitative_job'
import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  ExerciseAlreadyCompletedError,
  ExerciseResultNotFoundError,
  QualitativeAnalysisNotRetryableError,
} from '#exceptions/exercise_result_errors'
import { mapEmployee } from '#mappers/employee_mapper'
import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { ExerciseAccessService } from '#services/exercise_access_service'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { NotificationService } from '#services/notification_service'
import {
  EXERCISE_DRAFT_ORIGINS,
  exerciceResultStatusValues,
  exerciceResultTypesValues,
  type ExerciseDraftOrigin,
  QUALITATIVE_ANALYSIS_STATUSES,
} from '#shared/constants/exercises'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { getExerciseProgress } from '#shared/helpers/exercise_progress'
import type { ExerciseSavedState } from '#shared/types/exercise/access'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import { forNoKeyUpdate } from '#utils/row_lock'
import { inject } from '@adonisjs/core'
import env from '#start/env'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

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
  /**
   * L'accès aux exercices (plan B2B / forfait B2C) vit dans
   * `ExerciseAccessService` (#100) ; ce service ne décide que de l'analyse IA.
   */
  constructor(private access: ExerciseAccessService) {}

  /**
   * Réinitialise un exercice : supprime les résultats et brouillons du type
   * donné pour ce candidat (les notes liées partent en cascade), qui peut alors
   * le refaire. Les étapes du plan ne sont pas modifiées.
   */
  public async resetForEmployee(user: User, employeeId: number, type: string): Promise<void> {
    const employee = await this.findTeamEmployee(user, employeeId)
    if (!employee) throw new EmployeeNotFoundError()
    const normalized = type.toLowerCase()
    if (!(exerciceResultTypesValues as readonly string[]).includes(normalized)) {
      throw new ExerciseResultNotFoundError()
    }
    const deleted = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', normalized)
      .delete()
    if (!deleted[0]) throw new ExerciseResultNotFoundError()
  }

  /** Candidat du périmètre de l'utilisateur (`teamEmployeeScope`), ou `null`. */
  public async findTeamEmployee(user: User, employeeId: number): Promise<Employee | null> {
    return Employee.query().where('id', employeeId).where(teamEmployeeScope(user)).first()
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
   * Statut d'analyse montré au conseiller (#171) : seulement pour un résultat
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
   * Relance manuelle d'une analyse IA en échec définitif (#171), depuis la
   * page de résultat du conseiller : vise la même ligne que la page
   * (`findLatestResult`). Le droit B2C est revérifié (exercice verrouillé →
   * refus) ; le job revérifie encore à l'exécution.
   */
  public async retryFailedAnalysis(user: User, employeeId: number, type: string): Promise<void> {
    const employee = await this.findTeamEmployee(user, employeeId)
    if (!employee) throw new EmployeeNotFoundError()
    const result = await this.findLatestResult(employee.id, type)
    if (!result) throw new ExerciseResultNotFoundError()
    if (this.analysisStatusForDisplay(result) !== QUALITATIVE_ANALYSIS_STATUSES.FAILED) {
      throw new QualitativeAnalysisNotRetryableError()
    }
    const allowed = await this.access.shouldRunAiAnalysis(
      employee,
      result.type,
      // Marqueur `analyzedAt` (#168), pas le texte : politique B2C « une analyse ».
      Boolean(result.analyzedAt)
    )
    if (!allowed) throw new QualitativeAnalysisNotRetryableError()

    await this.queueQualitativeAnalysis(result)
  }

  /**
   * Ouvre une demande d'analyse (`pending`, nouvel identifiant de demande) puis
   * enfile le job (#171). Avec le driver `sync` hors test, le job tourne en
   * arrière-plan (cf. `awaitsQualitativeAnalysisInline`).
   */
  private async queueQualitativeAnalysis(result: ExerciseResult): Promise<void> {
    const payload = await requestQualitativeAnalysis(result.id)
    const analysis = AnalyzeExerciseQualitativeJob.dispatch(payload).toQueue(QUEUE_NAMES.ai)
    if (awaitsQualitativeAnalysisInline()) {
      await analysis
    } else {
      void Promise.resolve(analysis).catch((error: unknown) => {
        logger.error(
          {
            exerciseResultId: result.id,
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
          { ...(completed.data ?? {}), step: 2 },
          completed.updatedAt
        )
  }

  public async saveResult(input: SaveResultInput): Promise<EmployeeDto> {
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

      // `quantitativeScore` et `qualitativeAnalysis` ne viennent jamais du client
      // (#168) : seul `AnalyzeExerciseQualitativeJob` écrit l'analyse.
      let row: ExerciseResult
      if (existing) {
        existing.merge({
          status: input.status,
          date: input.date ? DateTime.fromISO(input.date) : existing.date,
          duration: input.duration ?? existing.duration,
          progressPercent,
          data: input.data,
          // La tentative validée devient le résultat (#217).
          attemptData: null,
          attemptUpdatedAt: null,
        })
        // Réponses modifiées : l'analyse décrivait les anciennes, elle est
        // effacée (relancée ci-dessous si la politique IA le permet).
        if (!isDeepStrictEqual(existing.$original.data ?? {}, input.data ?? {})) {
          existing.qualitativeAnalysis = null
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
            data: input.data,
          },
          { client: trx }
        )
      }

      await this.recomputePlanSteps(input.employeeId, input.type, trx)
      return { employee: locked, resultRow: row, hadAnalysis: analyzed }
    })

    if (resultRow.status === exerciceResultStatusValues.COMPLETED) {
      if (await this.access.shouldRunAiAnalysis(employee, input.type, hadAnalysis)) {
        await this.queueQualitativeAnalysis(resultRow)
      }

      if (employee.advisorId) {
        const notifService = new NotificationService()
        await notifService.notify({
          userId: employee.advisorId,
          type: NOTIFICATION_TYPES.EXERCISE_COMPLETED,
          title: `Exercice terminé par ${employee.name}`,
          body: `L'exercice "${input.type}" vient d'être complété.`,
          meta: { employeeId: employee.id, exerciseType: input.type },
        })
      }
    }

    const loaded = await Employee.query()
      .where('id', employee.id)
      .preload('experiences')
      .preload('educations')
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))
      .firstOrFail()

    return mapEmployee(loaded)
  }

  /**
   * Secure completion flags: never trust `input.plan` coming from the client (it
   * can be forged); recompute completion for unlocked support plan steps that are
   * associated with the exercise type just saved. A step is completed iff all its
   * associated exercises have a latest result with status `completed`. Steps
   * without exercises are auto-completed.
   */
  private async recomputePlanSteps(
    employeeId: number,
    type: ExerciseResult['type'],
    trx: TransactionClientContract
  ): Promise<void> {
    const steps = await SupportPlanStep.query({ client: trx })
      .where('employeeId', employeeId)
      .where('isLocked', false)
      .whereHas('exercises', (q) => q.where('exerciseType', type))
      .preload('exercises')
    if (steps.length === 0) return

    const exerciseTypes = [
      ...new Set(steps.flatMap((step) => (step.exercises ?? []).map((ex) => ex.exerciseType))),
    ]
    const results =
      exerciseTypes.length > 0
        ? await ExerciseResult.query({ client: trx })
            .where('employeeId', employeeId)
            .whereIn('type', exerciseTypes)
        : []
    const latestResultByType = new Map(results.map((r) => [r.type, r]))

    for (const step of steps) {
      const completed = (step.exercises ?? []).every(
        (ex) =>
          latestResultByType.get(ex.exerciseType)?.status === exerciceResultStatusValues.COMPLETED
      )
      if (step.completed !== completed) {
        step.completed = completed
        await step.useTransaction(trx).save()
      }
    }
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
        data: input.data,
        quantitativeScore: null,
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
            attemptData: JSON.stringify(input.data),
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

  /** Fiche verrouillée (`FOR NO KEY UPDATE`) jusqu'à la fin de `trx` : sérialise les écritures d'exercice d'un candidat. */
  private async lockEmployee(
    employeeId: number,
    trx: TransactionClientContract
  ): Promise<Employee> {
    return forNoKeyUpdate(Employee.query({ client: trx }).where('id', employeeId)).firstOrFail()
  }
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
