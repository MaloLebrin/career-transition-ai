import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  SupportPlanStepInvalidDateError,
  SupportPlanStepNotFoundError,
} from '#exceptions/support_plan_step_errors'
import Employee from '#models/employee'
import SupportPlanStep from '#models/support_plan_step'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import type User from '#models/user'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { SupportPlanCompletionService } from '#services/support_plan_completion_service'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { forNoKeyUpdate } from '#utils/row_lock'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { exerciceResultTypesValues, type ExerciceResultType } from '#shared/constants/exercises'
import { isB2cAccount } from '#shared/helpers/b2c_access'
import { canManageSupportPlan } from '#shared/helpers/support_plan'
import type {
  CreateSupportPlanStepInput,
  UpdateSupportPlanStepInput,
} from '#shared/types/support_plan_step/inputs'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/**
 * ISO 8601 → `DateTime`, `null` pour une valeur vide. Les validateurs n'acceptent
 * que des dates ISO valides (`isoDateString`) ; une date invalide qui arriverait
 * quand même lève `SupportPlanStepInvalidDateError` (422) plutôt qu'une 500.
 */
function toDateTime(value: string | null | undefined): DateTime | null {
  if (!value) return null
  const date = DateTime.fromISO(value)
  if (!date.isValid) throw new SupportPlanStepInvalidDateError()
  return date
}

/**
 * Rendez-vous (étapes) du plan d'accompagnement d'un candidat, gérés par son
 * équipe (#181).
 *
 * Le candidat est lu dans le périmètre de l'équipe (`teamEmployeeScope`), restreint
 * pour un expert aux candidats assignés (`canManageSupportPlan`, #218), et le
 * rendez-vous doit lui appartenir : hors de portée → 404, jamais 403. Chaque
 * écriture (étape + exercices associés) se fait dans une seule transaction :
 * un échec au milieu du remplacement des exercices ne laisse pas un rendez-vous
 * sans exercices. Le contrôle de rôle est porté par la route.
 *
 * Une étape n'ouvre rien à un particulier : ses exercices et ses résultats
 * suivent le forfait (`ExerciseAccessService`).
 *
 * La validation d'une étape (`completed`) est écrite par
 * `SupportPlanCompletionService` dans la même transaction (#219).
 *
 * Les notifications du candidat (#70) partent après la validation de la
 * transaction, jamais pour une écriture annulée.
 */
@inject()
export class SupportPlanStepsService {
  private readonly completion = new SupportPlanCompletionService()

  constructor(private candidateNotifications: CandidateNotificationsService) {}

  /** Crée un rendez-vous, à la suite des existants si `sortOrder` est absent. */
  public async create(
    user: User,
    employeeId: number,
    input: CreateSupportPlanStepInput
  ): Promise<SupportPlanStep> {
    const { employee, step } = await db.transaction(async (trx) => {
      const target = await this.findEmployee(user, employeeId, trx)
      const created = await SupportPlanStep.create(
        {
          employeeId: target.id,
          advisorId: user.id,
          title: input.title ?? null,
          description: input.description ?? null,
          instructions: input.instructions ?? null,
          dueDate: toDateTime(input.dueDate),
          scheduledAt: toDateTime(input.scheduledAt),
          status: input.status ?? APPOINTMENTS_STATUSES.SCHEDULED,
          locationOrLink: input.locationOrLink ?? null,
          sortOrder: input.sortOrder ?? (await this.nextSortOrder(target.id, trx)),
          isLocked: input.isLocked ?? true,
          completed: false,
        },
        { client: trx }
      )
      if (input.associatedExercises?.length) {
        await this.replaceExercises(created, input.associatedExercises, trx)
        await this.completion.recomputeAfterExercisesChange(created, false, trx)
      }
      return { employee: target, step: created }
    })

    await this.announce(employee, step, { opened: !step.isLocked, scheduled: !!step.scheduledAt })
    return step
  }

  /**
   * Met à jour les champs fournis. `associatedExercises` présent remplace la
   * liste (vide = aucun exercice), absent la conserve.
   */
  public async update(
    user: User,
    employeeId: number,
    stepId: number,
    input: UpdateSupportPlanStepInput
  ): Promise<SupportPlanStep> {
    const { employee, step, wasLocked, previousScheduledAt } = await db.transaction(async (trx) => {
      const target = await this.findEmployee(user, employeeId, trx)
      const found = await this.findStep(target, stepId, trx)
      const before = {
        wasLocked: found.isLocked,
        previousScheduledAt: found.scheduledAt?.toMillis() ?? null,
      }

      found.merge(this.changes(input))
      await found.save()

      if (input.associatedExercises !== undefined) {
        const hadExercises = await this.replaceExercises(found, input.associatedExercises, trx)
        await this.completion.recomputeAfterExercisesChange(found, hadExercises, trx)
      }
      return { employee: target, step: found, ...before }
    })

    await this.announce(employee, step, {
      opened: wasLocked && !step.isLocked,
      scheduled: !!step.scheduledAt && step.scheduledAt.toMillis() !== previousScheduledAt,
    })
    return step
  }

  /**
   * Supprime un rendez-vous (ses exercices partent en cascade) et renumérote les
   * suivants dans la même transaction : jamais « RDV 1, RDV 3 » (#219).
   */
  public async destroy(user: User, employeeId: number, stepId: number): Promise<void> {
    await db.transaction(async (trx) => {
      const employee = await this.findEmployee(user, employeeId, trx)
      const step = await this.findStep(employee, stepId, trx)
      await step.delete()
      await this.renumber(employee.id, trx)
    })
  }

  /** Valide ou rouvre à la main un rendez-vous sans exercice (#219). */
  public async setCompleted(
    user: User,
    employeeId: number,
    stepId: number,
    completed: boolean
  ): Promise<void> {
    await db.transaction(async (trx) => {
      const employee = await this.findEmployee(user, employeeId, trx)
      const step = await this.findStep(employee, stepId, trx)
      await this.completion.setManually(step, completed, trx)
    })
  }

  /**
   * Verrouille ou déverrouille un rendez-vous. Le candidat n'est notifié que
   * lorsqu'une étape verrouillée s'ouvre.
   */
  public async setLocked(
    user: User,
    employeeId: number,
    stepId: number,
    locked: boolean
  ): Promise<SupportPlanStep> {
    const { employee, step, wasLocked } = await db.transaction(async (trx) => {
      const target = await this.findEmployee(user, employeeId, trx)
      const found = await this.findStep(target, stepId, trx)
      const before = found.isLocked
      found.isLocked = locked
      await found.save()
      return { employee: target, step: found, wasLocked: before }
    })

    await this.announce(employee, step, { opened: wasLocked && !locked, scheduled: false })
    return step
  }

  /**
   * Prévient le candidat d'une écriture. Un particulier ne reçoit qu'une
   * notification quand la même écriture ouvre et date l'étape : celle du
   * rendez-vous, qui mène à l'étape ouverte (#218).
   */
  private async announce(
    employee: Employee,
    step: SupportPlanStep,
    { opened, scheduled }: { opened: boolean; scheduled: boolean }
  ): Promise<void> {
    const merged = scheduled && isB2cAccount(employee.accountType)
    if (opened && !merged) await this.candidateNotifications.stepUnlocked(employee, step)
    if (scheduled) await this.candidateNotifications.appointmentScheduled(employee, step)
  }

  /**
   * Fiche verrouillée jusqu'à la fin de la transaction, comme pour un résultat
   * d'exercice : numérotation et validation ne se croisent pas (#219).
   */
  private async findEmployee(
    user: User,
    employeeId: number,
    trx: TransactionClientContract
  ): Promise<Employee> {
    const employee = await forNoKeyUpdate(
      Employee.query({ client: trx }).where('id', employeeId).where(teamEmployeeScope(user))
    ).first()
    if (!employee || !canManageSupportPlan(user, employee)) throw new EmployeeNotFoundError()
    return employee
  }

  private async findStep(
    employee: Employee,
    stepId: number,
    trx: TransactionClientContract
  ): Promise<SupportPlanStep> {
    // Verrou de la ligne jusqu'à la fin de la transaction : deux écritures sur le
    // même rendez-vous s'enchaînent au lieu de supprimer/réinsérer ses exercices
    // en même temps (sinon la seconde insertion heurte l'index unique, 23505).
    const step = await forNoKeyUpdate(
      SupportPlanStep.query({ client: trx }).where('id', stepId).where('employeeId', employee.id)
    ).first()
    if (!step) throw new SupportPlanStepNotFoundError()
    return step
  }

  /** Numéros 0..n-1 dans l'ordre du plan, sans toucher à `updated_at`. */
  private async renumber(employeeId: number, trx: TransactionClientContract): Promise<void> {
    const steps = await SupportPlanStep.query({ client: trx })
      .where('employeeId', employeeId)
      .orderBy('sortOrder')
      .orderBy('id')
    const moved = steps
      .map((step, position) => ({ id: step.id, from: step.sortOrder, position }))
      .filter(({ from, position }) => from !== position)

    for (const { id, position } of moved) {
      await trx.from('support_plan_steps').where('id', id).update({ sort_order: position })
    }
  }

  /** Même règle que le numéro annoncé par l'interface (`nextStepNumber`, #219). */
  private async nextSortOrder(employeeId: number, trx: TransactionClientContract) {
    const row = await SupportPlanStep.query({ client: trx })
      .where('employeeId', employeeId)
      .max('sort_order as max')
      .first()
    const max = row?.$extras?.max
    return max === null || max === undefined ? 0 : Number(max) + 1
  }

  /** Champs du modèle à modifier : seuls les champs présents dans `input`. */
  private changes(input: UpdateSupportPlanStepInput): Partial<SupportPlanStep> {
    const changes: Partial<SupportPlanStep> = {}
    if (input.title !== undefined) changes.title = input.title ?? null
    if (input.description !== undefined) changes.description = input.description ?? null
    if (input.instructions !== undefined) changes.instructions = input.instructions ?? null
    if (input.dueDate !== undefined) changes.dueDate = toDateTime(input.dueDate)
    if (input.scheduledAt !== undefined) changes.scheduledAt = toDateTime(input.scheduledAt)
    if (input.endedAt !== undefined) changes.endedAt = toDateTime(input.endedAt)
    if (input.status !== undefined) changes.status = input.status
    if (input.locationOrLink !== undefined) changes.locationOrLink = input.locationOrLink ?? null
    if (input.sortOrder !== undefined) changes.sortOrder = input.sortOrder
    if (input.isLocked !== undefined) changes.isLocked = input.isLocked
    if (input.notes !== undefined) changes.notes = input.notes ?? null
    return changes
  }

  /**
   * Remplace les exercices associés, dans l'ordre donné, dans la transaction.
   * Renvoie `true` si l'étape en avait déjà. Un type retiré (#228), invisible à
   * l'écran, n'est ni supprimé ni compté.
   */
  private async replaceExercises(
    step: SupportPlanStep,
    exerciseTypes: ExerciceResultType[],
    trx: TransactionClientContract
  ): Promise<boolean> {
    const deleted = await SupportPlanStepExercise.query({ client: trx })
      .where('supportPlanStepId', step.id)
      .whereIn('exerciseType', exerciceResultTypesValues)
      .delete()
    const hadExercises = Number(deleted[0]) > 0
    if (exerciseTypes.length === 0) return hadExercises
    await SupportPlanStepExercise.createMany(
      exerciseTypes.map((exerciseType, index) => ({
        supportPlanStepId: step.id,
        exerciseType,
        sortOrder: index,
      })),
      { client: trx }
    )
    return hadExercises
  }
}
