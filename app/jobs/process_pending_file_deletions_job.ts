import { FileDeletionOutboxService } from '#services/file_deletion_outbox_service'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'

type ProcessPendingFileDeletionsPayload = {
  limit?: number
}

/**
 * Retente les suppressions de fichiers Cloudinary restées dans l'outbox
 * `pending_file_deletions` (#175), planifié chaque heure dans
 * `start/scheduler.ts`. Chaque échec est signalé par fichier et reste en
 * attente pour l'exécution suivante ; les retries du job couvrent une panne
 * plus large (base indisponible).
 */
export default class ProcessPendingFileDeletionsJob extends Job<ProcessPendingFileDeletionsPayload> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.default,
    maxRetries: 3,
  }

  async execute() {
    const outbox = await app.container.make(FileDeletionOutboxService)
    const result = await outbox.drain(this.payload.limit)
    if (result.destroyed > 0 || result.failed > 0) {
      logger.info(result, 'Pending file deletions processed')
    }
  }
}
