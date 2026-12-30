import { StalePaymentsService } from '#services/billing/stale_payments_service'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'

/**
 * Recoupe avec Stripe les paiements restés `pending` et reprend les effets de
 * déblocage qui n'ont pas abouti (#212), planifié chaque heure dans
 * `start/scheduler.ts`. Règles dans `StalePaymentsService`.
 */
export default class SweepStalePaymentsJob extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.default,
    maxRetries: 1,
  }

  async execute() {
    const payments = await app.container.make(StalePaymentsService)
    const result = await payments.sweep()
    if (Object.values(result).some((count) => count > 0)) {
      logger.info(result, 'Stale payments swept')
    }
  }
}
