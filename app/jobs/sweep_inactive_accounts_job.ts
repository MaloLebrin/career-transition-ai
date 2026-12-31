import { InactiveAccountsService } from '#services/inactive_accounts_service'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'

/**
 * Avertit puis efface les comptes particuliers inactifs (#195), planifié chaque
 * nuit dans `start/scheduler.ts`. Règles dans `InactiveAccountsService` ; aucune
 * durée n'est acceptée dans le payload.
 */
export default class SweepInactiveAccountsJob extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.default,
    maxRetries: 1,
  }

  async execute() {
    const accounts = await app.container.make(InactiveAccountsService)
    logger.info(await accounts.sweep(), 'Inactive accounts swept')
  }
}
