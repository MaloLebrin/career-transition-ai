import { isDeepStrictEqual } from 'node:util'
import type { EmployeeDto } from '#dtos/employee_dto'
import AnalyzeExerciseQualitativeJob, {
  requestQualitativeAnalysis,
} from '#jobs/analyze_exercise_qualitative_job'
import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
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
  exerciceResultStatusValues,
  exerciceResultTypesValues,
  QUALITATIVE_ANALYSIS_STATUSES,
} from '#shared/constants/exercises'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { getExerciseProgress } from '#shared/helpers/exercise_progress'
import type { CandidateExerciseState, ExerciseInitialDraft } from '#shared/types/exercise/access'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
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

  /** Dernier brouillon d'un candidat pour un type d'exercice, ou `null`. */
  public async findLatestDraft(
    employeeId: number,
    type: ExerciseResult['type']
  ): Promise<ExerciseInitialDraft | null> {
    const draft = await ExerciseResult.query()
      .where('employeeId', employeeId)
      .andWhere('type', type)
      .andWhere('status', exerciceResultStatusValues.DRAFT)
      .orderBy('updatedAt', 'desc')
      .first()

    return draft ? toInitialDraft(draft, draft.data ?? {}) : null
  }

  /**
   * État repris par l'outil d'exercice côté candidat : le brouillon en cours,
   * sinon le résultat terminé pré-rempli à l'étape 2 (les outils attendent
   * `step` dans leurs données), sinon rien.
   */
  public async findDraftOrCompletedForCandidate(
    employeeId: number,
    type: ExerciseResult['type']
  ): Promise<CandidateExerciseState> {
    const draft = await this.findLatestDraft(employeeId, type)
    if (draft) {
      return {
        initialDraft: draft,
        exerciseProgressPercent: getExerciseProgress(
          String(type),
          draft.data,
          exerciceResultStatusValues.DRAFT
        ),
      }
    }

    const completed = await ExerciseResult.query()
      .where('employeeId', employeeId)
      .andWhere('type', type)
      .andWhere('status', exerciceResultStatusValues.COMPLETED)
      .orderBy('date', 'desc')
      .orderBy('updatedAt', 'desc')
      .first()
    if (!completed) {
      return { initialDraft: null, exerciseProgressPercent: 0 }
    }

    return {
      initialDraft: toInitialDraft(completed, { ...(completed.data ?? {}), step: 2 }),
      exerciseProgressPercent: getExerciseProgress(
        String(type),
        completed.data ?? {},
        completed.status
      ),
    }
  }

  public async saveResult(input: SaveResultInput): Promise<EmployeeDto> {
    const employee = await Employee.findOrFail(input.employeeId)

    const progressPercent = getExerciseProgress(String(input.type), input.data ?? {}, input.status)

    // Résultat et étapes du plan recalculées en une transaction (#173) : jamais un
    // résultat enregistré sans ses étapes à jour. Analyse IA et notification après le commit.
    const { resultRow, hadAnalysis } = await db.transaction(async (trx) => {
      const existing = await ExerciseResult.query({ client: trx })
        .where('employeeId', employee.id)
        .andWhere('type', input.type)
        .forUpdate()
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
            employeeId: employee.id,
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
      return { resultRow: row, hadAnalysis: analyzed }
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
   * Une analyse IA existante n'est jamais effacée : sinon un retour
   * completed → draft rouvrirait le droit à une analyse gratuite (B2C, #100).
   */
  public async saveDraft(input: SaveDraftInput): Promise<void> {
    const employee = await Employee.findOrFail(input.employeeId)

    const progressPercent = getExerciseProgress(
      String(input.type),
      input.data ?? {},
      exerciceResultStatusValues.DRAFT
    )

    // First, try to update an existing draft (most common path).
    const existingDraft = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', input.type)
      .andWhere('status', exerciceResultStatusValues.DRAFT)
      .first()

    if (existingDraft) {
      existingDraft.merge({
        status: exerciceResultStatusValues.DRAFT,
        date: null,
        duration: null,
        progressPercent,
        data: input.data,
        quantitativeScore: null,
      })
      await existingDraft.save()
      return
    }

    // If the latest row is completed, never create a draft (avoid downgrading).
    const existingCompleted = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', input.type)
      .andWhere('status', exerciceResultStatusValues.COMPLETED)
      .first()

    if (existingCompleted) {
      return
    }

    // Otherwise create a draft. Under concurrency, two requests can race here.
    // If the unique draft index triggers, fallback to updating the winning draft.
    //
    // L'insert tourne dans sa propre transaction : sur Postgres, une requête en
    // erreur invalide toute la transaction englobante (« current transaction is
    // aborted »). Sans ce point de sauvegarde, le repli ci-dessous échouerait
    // dès que `saveDraft` est appelé depuis une transaction ouverte (tests sous
    // `withGlobalTransaction()`, ou un futur appelant transactionnel).
    try {
      await db.transaction(async (trx) => {
        await ExerciseResult.create(
          {
            employeeId: employee.id,
            type: input.type,
            status: exerciceResultStatusValues.DRAFT,
            date: null,
            duration: null,
            progressPercent,
            data: input.data,
            quantitativeScore: null,
            qualitativeAnalysis: null,
          },
          { client: trx }
        )
      })
    } catch (err: any) {
      const msg = String(err?.message ?? '')
      const looksLikeDraftUniqueViolation =
        msg.includes('exercise_results_one_draft_per_employee_type') ||
        msg.toLowerCase().includes('unique') ||
        msg.toLowerCase().includes('duplicate')

      if (!looksLikeDraftUniqueViolation) {
        throw err
      }

      const winnerDraft = await ExerciseResult.query()
        .where('employeeId', employee.id)
        .andWhere('type', input.type)
        .andWhere('status', exerciceResultStatusValues.DRAFT)
        .first()

      if (!winnerDraft) {
        throw err
      }

      winnerDraft.merge({
        status: exerciceResultStatusValues.DRAFT,
        date: null,
        duration: null,
        progressPercent,
        data: input.data,
        quantitativeScore: null,
      })
      await winnerDraft.save()
    }
  }

  /** @deprecated utiliser `findLatestDraft(employeeId, type)`. */
  public async fetchDraft(input: SaveDraftInput): Promise<ExerciseInitialDraft | null> {
    return this.findLatestDraft(input.employeeId, input.type)
  }
}

function toInitialDraft(row: ExerciseResult, data: Record<string, unknown>): ExerciseInitialDraft {
  return {
    employeeId: row.employeeId,
    type: row.type,
    lastUpdated: row.updatedAt.toISO() || new Date().toISOString(),
    data,
  }
}
