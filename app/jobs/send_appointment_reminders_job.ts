import { AppointmentRemindersService } from '#services/appointment_reminders_service'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'

/**
 * Rappelle aux candidats leur rendez-vous du lendemain (#237), planifié chaque
 * heure de la journée dans `start/scheduler.ts` : un passage manqué est rattrapé
 * par le suivant, sans doublon. Règles dans `AppointmentRemindersService`.
 */
export default class SendAppointmentRemindersJob extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.default,
    maxRetries: 1,
  }

  async execute() {
    const reminders = await app.container.make(AppointmentRemindersService)
    const result = await reminders.sendForTomorrow()
    if (result.sent > 0 || result.failed > 0) logger.info(result, 'Appointment reminders sent')
  }
}
