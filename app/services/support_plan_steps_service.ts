import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  AppointmentNotScheduledError,
  AppointmentNotStartedError,
  AppointmentStatusConflictError,
  SupportPlanStepInvalidDateError,
  SupportPlanStepNotFoundError,
} from '#exceptions/support_plan_step_errors'
import Employee from '#models/employee'
import SupportPlanStep from '#models/support_plan_step'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import type User from '#models/user'
import { remindedSlot } from '#services/appointment_reminders_service'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { SupportPlanCompletionService } from '#services/support_plan_completion_service'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { TeamNotificationsService } from '#services/team_notifications_service'
import { forNoKeyUpdate } from '#utils/row_lock'
import { APPOINTMENTS_STATUSES, type AppointmentStatus } from '#shared/constants/appointment'
import { exerciceResultTypesValues, type ExerciceResultType } from '#shared/constants/exercises'
import { hasAppointmentStarted, nextAppointmentStatuses } from '#shared/helpers/appointment'
import { canManageSupportPlan } from '#shared/helpers/support_plan'
import type { AppointmentChange } from '#shared/types/support_plan_step/appointment'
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
 * Le statut du rendez-vous (`setAppointmentStatus`, #237) ne touche ni au verrou
 * ni à la validation de l'étape ; un nouvel horaire le remet à « planifié ».
 *
 * Les notifications (candidat #70, conseiller de la fiche #237) partent après la validation de la
 * transaction, jamais pour une écriture annulée.
 */
@inject()
export class SupportPlanStepsService {
  private readonly completion = new SupportPlanCompletionService()

  constructor(
    private candidateNotifications: CandidateNotificationsService,
    private teamNotifications: TeamNotificationsService
  ) {}

  /** Crée un rendez-vous, à la suite des existants si `sortOrder` est absent. */
  public async create(
    user: User,
    employeeId: number,
    input: CreateSupportPlanStepInput
  ): Promise<SupportPlanStep> {
    const { employee, step } = await db.transaction(async (trx) => {
      const target = await this.findEmployee(user, employeeId, trx)
      const scheduledAt = toDateTime(input.scheduledAt)
      const created = await SupportPlanStep.create(
        {
          employeeId: target.id,
          advisorId: user.id,
          title: input.title ?? null,
          description: input.description ?? null,
          instructions: input.instructions ?? null,
          dueDate: toDateTime(input.dueDate),
          scheduledAt,
          remindedFor: remindedSlot(scheduledAt),
          status: APPOINTMENTS_STATUSES.SCHEDULED,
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

    await this.announce(user, employee, step, {
      opened: !step.isLocked,
      appointment: step.scheduledAt ? { kind: 'scheduled' } : null,
    })
    return step
  }

  /**
   * Met à jour les champs fournis. `associatedExercises` présent remplace la
   * liste (vide = aucun exercice), absent la conserve. Un nouvel horaire remet
   * le rendez-vous à « planifié » et rouvre le droit au rappel (#237).
   */
  public async update(
    user: User,
    employeeId: number,
    stepId: number,
    input: UpdateSupportPlanStepInput
  ): Promise<SupportPlanStep> {
    const { employee, step, wasLocked, appointment } = await db.transaction(async (trx) => {
      const target = await this.findEmployee(user, employeeId, trx)
      const found = await this.findStep(target, stepId, trx)
      const before = {
        isLocked: found.isLocked,
        status: found.status,
        scheduledAt: found.scheduledAt,
      }

      found.merge(this.changes(input))
      const moved = found.scheduledAt?.toMillis() !== before.scheduledAt?.toMillis()
      if (moved) {
        found.status = APPOINTMENTS_STATUSES.SCHEDULED
        found.remindedFor = remindedSlot(found.scheduledAt)
      }
      await found.save()

      if (input.associatedExercises !== undefined) {
        const hadExercises = await this.replaceExercises(found, input.associatedExercises, trx)
        await this.completion.recomputeAfterExercisesChange(found, hadExercises, trx)
      }
      return {
        employee: target,
        step: found,
        wasLocked: before.isLocked,
        appointment: moved ? this.appointmentChange(before, found) : null,
      }
    })

    await this.announce(user, employee, step, {
      opened: wasLocked && !step.isLocked,
      appointment,
    })
    return step
  }

  /**
   * Supprime un rendez-vous (ses exercices partent en cascade) et renumérote les
   * suivants dans la même transaction : jamais « RDV 1, RDV 3 » (#219). Le
   * candidat est prévenu si un rendez-vous à venir disparaît avec l'étape (#237).
   */
  public async destroy(user: User, employeeId: number, stepId: number): Promise<void> {
    const { employee, step } = await db.transaction(async (trx) => {
      const target = await this.findEmployee(user, employeeId, trx)
      const found = await this.findStep(target, stepId, trx)
      await found.delete()
      await this.renumber(target.id, trx)
      return { employee: target, step: found }
    })

    await this.announce(user, employee, step, {
      opened: false,
      appointment: this.cancellationOf(step),
      deleted: true,
    })
  }

  /**
   * Statut du rendez-vous (#237) : terminé, annulé, absent, ou retour à
   * « planifié ». Reposer le statut actuel est sans effet. Le candidat est
   * prévenu d'une annulation, et d'un rendez-vous annulé puis rétabli, tant que
   * l'heure n'est pas passée.
   */
  public async setAppointmentStatus(
    user: User,
    employeeId: number,
    stepId: number,
    status: AppointmentStatus
  ): Promise<void> {
    const { employee, step, appointment } = await db.transaction(async (trx) => {
      const target = await this.findEmployee(user, employeeId, trx)
      const found = await this.findStep(target, stepId, trx)
      const unchanged = { employee: target, step: found, appointment: null }
      if (!found.scheduledAt) throw new AppointmentNotScheduledError()
      if (found.status === status) return unchanged
      this.assertStatusAllowed(found, status)

      const cancellation = this.cancellationOf(found)
      const restored =
        found.status === APPOINTMENTS_STATUSES.CANCELLED && !this.isPast(found.scheduledAt)
      found.status = status
      if (status === APPOINTMENTS_STATUSES.SCHEDULED) {
        found.remindedFor = remindedSlot(found.scheduledAt) ?? found.remindedFor
      }
      await found.save()

      const change: AppointmentChange | null =
        status === APPOINTMENTS_STATUSES.CANCELLED
          ? cancellation
          : restored
            ? { kind: 'scheduled' }
            : null
      return { ...unchanged, appointment: change }
    })

    await this.announce(user, employee, step, { opened: false, appointment })
  }

  private assertStatusAllowed(step: SupportPlanStep, status: AppointmentStatus): void {
    const state = { status: step.status, scheduledAt: step.scheduledAt?.toISO() }
    if (nextAppointmentStatuses(state).includes(status)) return
    if (step.status === APPOINTMENTS_STATUSES.SCHEDULED) throw new AppointmentNotStartedError()
    throw new AppointmentStatusConflictError()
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

    await this.announce(user, employee, step, {
      opened: wasLocked && !locked,
      appointment: null,
    })
    return step
  }

  /** Ce que le nouvel horaire change pour le candidat, `null` s'il n'a rien à apprendre (#237). */
  private appointmentChange(
    before: Pick<SupportPlanStep, 'status' | 'scheduledAt'>,
    step: SupportPlanStep
  ): AppointmentChange | null {
    if (!step.scheduledAt) return this.cancellationOf(before)
    const wasPlanned = before.status === APPOINTMENTS_STATUSES.SCHEDULED
    return wasPlanned && before.scheduledAt
      ? { kind: 'rescheduled', previous: before.scheduledAt }
      : { kind: 'scheduled' }
  }

  /** Annulation à annoncer : seulement un rendez-vous planifié et encore à venir (#237). */
  private cancellationOf({
    status,
    scheduledAt,
  }: Pick<SupportPlanStep, 'status' | 'scheduledAt'>): AppointmentChange | null {
    if (!scheduledAt || status !== APPOINTMENTS_STATUSES.SCHEDULED) return null
    return this.isPast(scheduledAt) ? null : { kind: 'cancelled', previous: scheduledAt }
  }

  private isPast(scheduledAt: DateTime): boolean {
    return hasAppointmentStarted(scheduledAt.toISO())
  }

  /**
   * Prévient d'une écriture le candidat, puis le conseiller de la fiche si elle
   * n'est pas de lui (#237). Le candidat ne reçoit qu'une notification quand la
   * même écriture ouvre et date l'étape : celle du rendez-vous, qui mène à
   * l'étape ouverte (#218).
   */
  private async announce(
    actor: User,
    employee: Employee,
    step: SupportPlanStep,
    {
      opened,
      appointment,
      deleted = false,
    }: { opened: boolean; appointment: AppointmentChange | null; deleted?: boolean }
  ): Promise<void> {
    const dated = appointment !== null && appointment.kind !== 'cancelled'
    if (opened && !dated) await this.candidateNotifications.stepUnlocked(employee, step)
    if (!appointment) return

    if (appointment.kind === 'scheduled') {
      await this.candidateNotifications.appointmentScheduled(employee, step)
    } else if (appointment.kind === 'rescheduled') {
      await this.candidateNotifications.appointmentRescheduled(employee, step, appointment.previous)
    } else {
      await this.candidateNotifications.appointmentCancelled(employee, step, {
        cancelled: appointment.previous,
        opensStep: !deleted && !step.isLocked,
      })
    }

    const at = appointment.kind === 'cancelled' ? appointment.previous : step.scheduledAt!
    await this.teamNotifications.appointmentChanged(
      employee,
      { kind: appointment.kind, at, stepId: step.id },
      actor.id
    )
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
