import { StalePdfExportsService } from '#services/stale_pdf_exports_service'
import { PDF_EXPORT_STALE_MINUTES } from '#shared/constants/pdf_export'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'

type RecoverStalePdfExportsPayload = {
  staleMinutes?: number
}

/**
 * Rattrape les exports PDF restés `pending` ou `processing` depuis plus de
 * `PDF_EXPORT_STALE_MINUTES` minutes (planifié toutes les 10 minutes dans
 * `start/scheduler.ts`), issue #174. Règles dans `StalePdfExportsService`.
 */
export default class RecoverStalePdfExportsJob extends Job<RecoverStalePdfExportsPayload> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.pdfs,
    maxRetries: 1,
  }

  async execute() {
    const staleMinutes = this.payload.staleMinutes ?? PDF_EXPORT_STALE_MINUTES
    const { requeued, failed } = await new StalePdfExportsService().recover(undefined, staleMinutes)
    if (requeued > 0 || failed > 0) {
      logger.warn({ requeued, failed, staleMinutes }, 'Stale PDF exports recovered')
    }
  }
}
