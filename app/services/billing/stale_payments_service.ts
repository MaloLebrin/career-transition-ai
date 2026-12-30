import CandidatePayment from '#models/candidate_payment'
import { CheckoutService } from '#services/billing/checkout_service'
import { EntitlementsService } from '#services/entitlements_service'
import { reportError } from '#services/error_tracking_service'
import { PAYMENT_PROVIDERS, PAYMENT_STATUSES, PAYMENT_SWEEP } from '#shared/constants/billing'
import type { PaymentSweepResult } from '#shared/types/billing/sweep'
import { inject } from '@adonisjs/core'
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import { DateTime } from 'luxon'

/**
 * Balayage des paiements restés sans issue (#212), appelé par
 * `SweepStalePaymentsJob` (planifié dans `start/scheduler.ts`).
 *
 * - `pending` trop anciens : recoupés avec Stripe par `CheckoutService.syncPending`,
 *   qui n'annule qu'une session expirée ou inexistante. Stripe injoignable :
 *   aucun statut ne change.
 * - droits ouverts dont les effets n'ont pas abouti (`unlock_effects_at` nul) :
 *   repris par `EntitlementsService.runUnlockEffects`, qui les exécute une seule fois.
 *
 * Chaque ligne est réservée par un passage conditionnel sur `updated_at` : deux
 * instances simultanées ne traitent pas la même, et une ligne durablement
 * bloquée passe derrière les autres au lieu d'occuper tout le lot.
 */
@inject()
export class StalePaymentsService {
  constructor(
    private checkout: CheckoutService,
    private entitlements: EntitlementsService
  ) {}

  public async sweep(
    now: DateTime = DateTime.now(),
    batchSize: number = PAYMENT_SWEEP.BATCH_SIZE
  ): Promise<PaymentSweepResult> {
    const pending = await this.syncStalePending(now, batchSize)
    const effects = await this.replayMissingEffects(now, batchSize)
    return {
      checked: pending.checked,
      settled: pending.settled,
      canceled: pending.canceled,
      effectsReplayed: effects.replayed,
      failed: pending.failed + effects.failed,
    }
  }

  private async syncStalePending(now: DateTime, batchSize: number) {
    const stale = () =>
      this.recheckable(now)
        .where('provider', PAYMENT_PROVIDERS.STRIPE)
        .where('status', PAYMENT_STATUSES.PENDING)
        .where('createdAt', '<', now.minus({ minutes: PAYMENT_SWEEP.PENDING_MINUTES }).toSQL()!)
    const payments = await stale().orderBy('updatedAt', 'asc').orderBy('id', 'asc').limit(batchSize)

    const result = { checked: 0, settled: 0, canceled: 0, failed: 0 }
    let consecutiveErrors = 0
    for (const payment of payments) {
      if (!(await this.claim(payment, stale, now))) continue
      try {
        const outcome = await this.checkout.syncPending(payment)
        result.checked += 1
        if (outcome === 'settled') result.settled += 1
        if (outcome === 'abandoned') result.canceled += 1
        consecutiveErrors = 0
      } catch (error) {
        this.report(error, 'sweep_pending', payment)
        result.failed += 1
        consecutiveErrors += 1
        if (consecutiveErrors >= PAYMENT_SWEEP.MAX_CONSECUTIVE_ERRORS) break
      }
    }
    return result
  }

  private async replayMissingEffects(now: DateTime, batchSize: number) {
    const missing = () =>
      this.recheckable(now)
        .where('status', PAYMENT_STATUSES.PAID)
        .whereNull('revokedAt')
        .whereNull('unlockEffectsAt')
        .where('paidAt', '<', now.minus({ minutes: PAYMENT_SWEEP.EFFECTS_MINUTES }).toSQL()!)
        .whereHas('employee', (query) => query.whereNull('deletedAt'))
    const payments = await missing()
      .preload('employee')
      .orderBy('updatedAt', 'asc')
      .orderBy('id', 'asc')
      .limit(batchSize)

    const result = { replayed: 0, failed: 0 }
    for (const payment of payments) {
      if (!(await this.claim(payment, missing, now))) continue
      try {
        await this.entitlements.runUnlockEffects(payment.employee, payment)
        result.replayed += 1
      } catch (error) {
        this.report(error, 'sweep_unlock_effects', payment)
        result.failed += 1
      }
    }
    return result
  }

  private recheckable(now: DateTime) {
    return CandidatePayment.query().where(
      'updatedAt',
      '<',
      now.minus({ minutes: PAYMENT_SWEEP.RECHECK_MINUTES }).toSQL()!
    )
  }

  /** `false` si une autre instance a pris la ligne, ou si elle a changé depuis la lecture. */
  private async claim(
    payment: CandidatePayment,
    eligible: () => ModelQueryBuilderContract<typeof CandidatePayment>,
    now: DateTime
  ): Promise<boolean> {
    const [claimed] = await eligible().where('id', payment.id).update({ updatedAt: now.toSQL() })
    return Number(claimed) > 0
  }

  private report(error: unknown, step: string, payment: CandidatePayment): void {
    reportError(error, {
      tags: { feature: 'stripe_payment', step },
      extra: { paymentId: payment.id },
    })
  }
}
