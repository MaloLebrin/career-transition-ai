import PurgeExpiredContactBlocksJob from '#jobs/purge_expired_contact_blocks_job'
import PurgeExpiredContactRequestsJob from '#jobs/purge_expired_contact_requests_job'
import PurgeExpiredNotificationsJob from '#jobs/purge_expired_notifications_job'
import SweepInactiveAccountsJob from '#jobs/sweep_inactive_accounts_job'
import ProcessPendingFileDeletionsJob from '#jobs/process_pending_file_deletions_job'
import PurgeExpiredPdfExportsJob from '#jobs/purge_expired_pdf_exports_job'
import RecoverStalePdfExportsJob from '#jobs/recover_stale_pdf_exports_job'
import SendAppointmentRemindersJob from '#jobs/send_appointment_reminders_job'
import SweepStalePaymentsJob from '#jobs/sweep_stale_payments_job'
import logger from '@adonisjs/core/services/logger'

/**
 * Tâches planifiées (preload `web`, cf. docs/QUEUES.md).
 *
 * Chaque planification porte un id fixe : l'enregistrement est un upsert dans
 * `queue_schedules`, rejoué sans doublon à chaque démarrage. Le worker les
 * exécute. Une erreur ici ne doit pas empêcher le serveur de démarrer.
 */
export const SCHEDULES = {
  purgeExpiredPdfExports: 'purge-expired-pdf-exports',
  purgeExpiredContactBlocks: 'purge-expired-contact-blocks',
  recoverStalePdfExports: 'recover-stale-pdf-exports',
  processPendingFileDeletions: 'process-pending-file-deletions',
  sweepStalePayments: 'sweep-stale-payments',
  sendAppointmentReminders: 'send-appointment-reminders',
  purgeExpiredNotifications: 'purge-expired-notifications',
  purgeExpiredContactRequests: 'purge-expired-contact-requests',
  sweepInactiveAccounts: 'sweep-inactive-accounts',
} as const

try {
  // Chaque nuit à 3 h (heure de Paris).
  await PurgeExpiredPdfExportsJob.schedule({})
    .id(SCHEDULES.purgeExpiredPdfExports)
    .cron('0 3 * * *')
    .timezone('Europe/Paris')
    .run()
  // Chaque nuit à 3 h 30 (heure de Paris).
  await PurgeExpiredContactBlocksJob.schedule({})
    .id(SCHEDULES.purgeExpiredContactBlocks)
    .cron('30 3 * * *')
    .timezone('Europe/Paris')
    .run()
  // Toutes les 10 minutes : exports PDF bloqués (#174).
  await RecoverStalePdfExportsJob.schedule({})
    .id(SCHEDULES.recoverStalePdfExports)
    .cron('*/10 * * * *')
    .run()
  // Chaque heure à la 20e minute : fichiers Cloudinary restés dans l'outbox (#175).
  await ProcessPendingFileDeletionsJob.schedule({})
    .id(SCHEDULES.processPendingFileDeletions)
    .cron('20 * * * *')
    .timezone('Europe/Paris')
    .run()
  // Chaque heure à la 40e minute : paiements restés sans issue (#212).
  await SweepStalePaymentsJob.schedule({})
    .id(SCHEDULES.sweepStalePayments)
    .cron('40 * * * *')
    .timezone('Europe/Paris')
    .run()
  // Chaque heure de 9 h 05 à 19 h 05 (heure de Paris) : rendez-vous du lendemain (#237).
  await SendAppointmentRemindersJob.schedule({})
    .id(SCHEDULES.sendAppointmentReminders)
    .cron('5 9-19 * * *')
    .timezone('Europe/Paris')
    .run()
  // Rétention automatique (#195), chaque nuit à 4 h, 4 h 10 et 4 h 30 (heure de Paris).
  await PurgeExpiredNotificationsJob.schedule({})
    .id(SCHEDULES.purgeExpiredNotifications)
    .cron('0 4 * * *')
    .timezone('Europe/Paris')
    .run()
  await PurgeExpiredContactRequestsJob.schedule({})
    .id(SCHEDULES.purgeExpiredContactRequests)
    .cron('10 4 * * *')
    .timezone('Europe/Paris')
    .run()
  await SweepInactiveAccountsJob.schedule({})
    .id(SCHEDULES.sweepInactiveAccounts)
    .cron('30 4 * * *')
    .timezone('Europe/Paris')
    .run()
} catch (error) {
  logger.error({ err: error }, 'Scheduling failed')
}
