import { DataRetentionService } from '#services/data_retention_service'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'

/** Supprime les notifications arrivées à échéance (#195), planifié chaque nuit. */
export default class PurgeExpiredNotificationsJob extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.default,
    maxRetries: 1,
  }

  async execute() {
    const purged = await new DataRetentionService().purgeNotifications()
    logger.info({ purged }, 'Expired notifications purged')
  }
}
