import { SupportPlanStepNotFoundError } from '#exceptions/support_plan_step_errors'
import type SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { SupportPlanStepDetailsService } from '#services/support_plan_step_details_service'
import {
  APPOINTMENT_DEFAULT_DURATION_MINUTES,
  APPOINTMENTS_STATUSES,
} from '#shared/constants/appointment'
import type { AppointmentCalendarFile } from '#shared/types/support_plan_step/appointment'
import { appUrl } from '#utils/app_url'
import { buildIcsEvent } from '#utils/ics_event'
import { inject } from '@adonisjs/core'

/**
 * Export `.ics` d'un rendez-vous (#237), pour qui peut déjà ouvrir l'étape
 * (`SupportPlanStepDetailsService`) : hors de portée, verrouillée côté candidat
 * ou sans date → 404. Le fichier part dans un agenda tiers : l'équipe y lit
 * l'id du candidat, jamais son nom, et la consigne n'y figure pas.
 */
@inject()
export class AppointmentCalendarService {
  constructor(private steps: SupportPlanStepDetailsService) {}

  public async forTeam(
    user: User,
    employeeId: number,
    stepId: number
  ): Promise<AppointmentCalendarFile> {
    const { step } = await this.steps.findForTeam(user, employeeId, stepId)
    return this.build(step, {
      summary: `Rendez-vous, candidat #${step.employeeId}`,
      path: `/dashboard/conseiller/employees/${step.employeeId}/steps/${step.id}`,
    })
  }

  public async forCandidate(user: User, stepId: number): Promise<AppointmentCalendarFile> {
    const { step } = await this.steps.findForCandidate(user, stepId)
    return this.build(step, {
      summary: step.title ? `Rendez-vous : ${step.title}` : 'Rendez-vous de suivi',
      path: `/dashboard/candidat/steps/${step.id}`,
    })
  }

  private build(
    step: SupportPlanStep,
    { summary, path }: { summary: string; path: string }
  ): AppointmentCalendarFile {
    if (!step.scheduledAt) throw new SupportPlanStepNotFoundError()
    const cancelled = step.status === APPOINTMENTS_STATUSES.CANCELLED
    return {
      fileName: `rendez-vous-${step.id}.ics`,
      content: buildIcsEvent({
        uid: `rendez-vous-${step.id}@jumpujob.fr`,
        sequence: Math.max(0, Math.floor(step.updatedAt.diff(step.createdAt).as('seconds'))),
        startsAt: step.scheduledAt,
        durationMinutes: APPOINTMENT_DEFAULT_DURATION_MINUTES,
        updatedAt: step.updatedAt,
        cancelled,
        summary: cancelled ? `Annulé : ${summary}` : summary,
        location: step.locationOrLink,
        url: appUrl(path),
      }),
    }
  }
}
