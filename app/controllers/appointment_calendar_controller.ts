import { AppointmentCalendarService } from '#services/appointment_calendar_service'
import { attachmentDisposition } from '#services/pdf_storage_service'
import type { AppointmentCalendarFile } from '#shared/types/support_plan_step/appointment'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

/** Téléchargement `.ics` d'un rendez-vous (#237), sur les droits de lecture de l'étape. */
@inject()
export default class AppointmentCalendarController {
  constructor(private calendar: AppointmentCalendarService) {}

  /** GET /dashboard/conseiller/employees/:id/steps/:stepId/calendar */
  public async showForTeam({ auth, params, response }: HttpContext) {
    const file = await this.calendar.forTeam(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId)
    )
    return this.download(response, file)
  }

  /** GET /dashboard/candidat/steps/:stepId/calendar */
  public async showForCandidate({ auth, params, response }: HttpContext) {
    const file = await this.calendar.forCandidate(auth.getUserOrFail(), Number(params.stepId))
    return this.download(response, file)
  }

  private download(response: HttpContext['response'], file: AppointmentCalendarFile) {
    response.header('Content-Type', 'text/calendar; charset=utf-8')
    response.header('Content-Disposition', attachmentDisposition(file.fileName))
    response.header('Cache-Control', 'private, no-store')
    return response.send(file.content)
  }
}
