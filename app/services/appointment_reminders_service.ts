import SupportPlanStep from '#models/support_plan_step'
import { CandidateArchiveService } from '#services/candidate_archive_service'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { reportError } from '#services/error_tracking_service'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { APP_TIME_ZONE } from '#shared/helpers/date'
import type { AppointmentRemindersResult } from '#shared/types/support_plan_step/appointment'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

/**
 * Valeur de `reminded_for` quand un horaire est posé (#237). Pris la veille ou le
 * jour même, le rendez-vous vient d'être annoncé : son rappel est réglé d'avance.
 * Sinon `null`, le rappel reste à envoyer. « Veille » = jour civil à Paris.
 */
export function remindedSlot(
  scheduledAt: DateTime | null,
  now: DateTime = DateTime.now()
): DateTime | null {
  if (!scheduledAt) return null
  const eve = scheduledAt.setZone(APP_TIME_ZONE).startOf('day').minus({ days: 1 })
  return now >= eve ? scheduledAt : null
}

/**
 * Rappel de la veille d'un rendez-vous (#237), au candidat seulement.
 *
 * Un seul par rendez-vous et par horaire : `reminded_for` prend la valeur de
 * `scheduled_at` dans un `UPDATE` conditionnel, **avant** l'envoi. Rejeu ou
 * second worker : la ligne ne correspond plus, rien ne part. Le jour visé se
 * calcule à l'exécution, un passage en retard ne rappelle jamais un rendez-vous
 * passé.
 */
@inject()
export class AppointmentRemindersService {
  constructor(
    private candidateNotifications: CandidateNotificationsService,
    private candidateArchive: CandidateArchiveService
  ) {}

  public async sendForTomorrow(
    now: DateTime = DateTime.now()
  ): Promise<AppointmentRemindersResult> {
    const steps = await this.dueSteps(now)
    const result: AppointmentRemindersResult = { sent: 0, failed: 0 }

    for (const step of steps) {
      try {
        if (await this.remind(step)) result.sent += 1
      } catch (error) {
        result.failed += 1
        reportError(error, {
          tags: { feature: 'appointment_reminder' },
          extra: { stepId: step.id },
        })
        logger.error({ err: error, stepId: step.id }, 'Rappel de rendez-vous non envoyé')
      }
    }
    return result
  }

  /** Rendez-vous planifiés demain (jour civil à Paris) d'un candidat au compte actif. */
  private dueSteps(now: DateTime): Promise<SupportPlanStep[]> {
    const tomorrow = now.setZone(APP_TIME_ZONE).startOf('day').plus({ days: 1 })
    return SupportPlanStep.query()
      .where('status', APPOINTMENTS_STATUSES.SCHEDULED)
      .where('scheduledAt', '>=', tomorrow.toJSDate())
      .where('scheduledAt', '<', tomorrow.plus({ days: 1 }).toJSDate())
      .whereRaw('reminded_for IS DISTINCT FROM scheduled_at')
      .whereHas('employee', (employee) =>
        employee.whereHas('user', (user) => user.whereNull('disabledAt').whereNull('deletedAt'))
      )
      .preload('employee', (employee) => employee.preload('user'))
      .orderBy('scheduledAt')
      .orderBy('id')
  }

  private async remind(step: SupportPlanStep): Promise<boolean> {
    if (await this.candidateArchive.isAccessClosed(step.employee.user)) return false
    if (!(await this.claim(step))) return false
    try {
      const sent = await this.candidateNotifications.appointmentReminder(step.employee, step)
      if (!sent) await this.release(step)
      return sent
    } catch (error) {
      await this.release(step)
      throw error
    }
  }

  /** `false` si un autre passage l'a pris, ou si le rendez-vous vient d'être annulé ou déplacé. */
  private async claim(step: SupportPlanStep): Promise<boolean> {
    const updated = await db
      .from('support_plan_steps')
      .where('id', step.id)
      .where('status', APPOINTMENTS_STATUSES.SCHEDULED)
      .where('scheduled_at', step.scheduledAt!.toJSDate())
      .whereRaw('reminded_for IS DISTINCT FROM scheduled_at')
      .update({ reminded_for: db.raw('scheduled_at') })
    return Number(updated) > 0
  }

  /** Rien n'est parti : le prochain passage de la journée réessaie. */
  private async release(step: SupportPlanStep): Promise<void> {
    await db
      .from('support_plan_steps')
      .where('id', step.id)
      .where('reminded_for', step.scheduledAt!.toJSDate())
      .update({ reminded_for: null })
  }
}
