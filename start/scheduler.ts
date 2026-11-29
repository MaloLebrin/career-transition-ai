import PurgeExpiredContactBlocksJob from '#jobs/purge_expired_contact_blocks_job'
import PurgeExpiredPdfExportsJob from '#jobs/purge_expired_pdf_exports_job'
import RecoverStalePdfExportsJob from '#jobs/recover_stale_pdf_exports_job'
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
} catch (error) {
  logger.error({ err: error }, 'Scheduling failed')
}
