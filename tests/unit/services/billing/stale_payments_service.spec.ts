import { CandidatePaymentFactory } from '#database/factories/candidate_payment_factory'
import CandidatePayment from '#models/candidate_payment'
import type Employee from '#models/employee'
import { CheckoutService } from '#services/billing/checkout_service'
import { PaymentsService } from '#services/billing/payments_service'
import { PromotionCodesService } from '#services/billing/promotion_codes_service'
import { StalePaymentsService } from '#services/billing/stale_payments_service'
import { EntitlementsService } from '#services/entitlements_service'
import { setErrorReporter } from '#services/error_tracking_service'
import { DUPLICATE_PAYMENT_REVOKE_REASON, PAYMENT_STATUSES } from '#shared/constants/billing'
import { createB2cCandidate, createSuperAdmin } from '#tests/support/actors'
import { testNotifications } from '#tests/support/entitlements'
import { FakeStripeGateway } from '#tests/support/fake_stripe'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/** Compte les effets du déblocage, sans lancer d'analyse. */
class SpyEntitlements extends EntitlementsService {
  unlocked: number[] = []
  failNext = false
  public async unlockResults(_employee: Employee, payment: CandidatePayment) {
    if (this.failNext) {
      this.failNext = false
      throw new Error('file indisponible (simulée)')
    }
    this.unlocked.push(payment.id)
  }
}

function makeSweep() {
  const stripe = new FakeStripeGateway()
  const entitlements = new SpyEntitlements(testNotifications())
  const checkout = new CheckoutService(
    stripe,
    entitlements,
    new PaymentsService(entitlements),
    new PromotionCodesService(stripe)
  )
  return { stripe, entitlements, service: new StalePaymentsService(checkout, entitlements) }
}

const HOURS_AGO = () => DateTime.now().minus({ hours: 3 })

async function age(payment: CandidatePayment, since = HOURS_AGO()) {
  await CandidatePayment.query()
    .where('id', payment.id)
    .update({ createdAt: since.toSQL(), updatedAt: since.toSQL() })
  return payment.refresh()
}

/** `pending` ancien, avec sa session Stripe (dont l'id peut ne pas avoir été enregistré). */
async function stalePending(stripe: FakeStripeGateway, options: { attached?: boolean } = {}) {
  const { user, employee } = await createB2cCandidate({ emailVerified: true })
  const payment = await CandidatePaymentFactory.merge({
    employeeId: employee.id,
    userId: user.id,
    organizationId: employee.organizationId,
    stripeCheckoutSessionId: null,
  }).create()
  const { id: sessionId } = await stripe.createCheckoutSession({
    paymentId: payment.id,
    employeeId: employee.id,
    amountCents: payment.amountCents,
    currency: payment.currency,
    productName: 'Forfait',
    customerEmail: user.email,
    successUrl: '',
    cancelUrl: '',
  })
  if (options.attached !== false) {
    await payment.merge({ stripeCheckoutSessionId: sessionId }).save()
  }
  return { employee, payment: await age(payment), sessionId }
}

test.group('StalePaymentsService — paiements en attente (#212)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  let captured: unknown[] = []
  group.each.setup(() => {
    captured = []
    const previous = setErrorReporter({ capture: (error) => void captured.push(error) })
    return () => {
      setErrorReporter(previous)
    }
  })

  test('réglé chez Stripe : payé et débloqué une fois, jamais annulé', async ({ assert }) => {
    const { service, stripe, entitlements } = makeSweep()
    const { payment, sessionId } = await stalePending(stripe)
    stripe.pay(sessionId)

    const result = await service.sweep()

    await payment.refresh()
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
    assert.deepEqual(entitlements.unlocked, [payment.id])
    assert.deepInclude(result, { checked: 1, settled: 1, canceled: 0, failed: 0 })
  })

  test('session expirée : annulé ; encore ouverte, en attente de règlement ou incohérente : inchangé', async ({
    assert,
  }) => {
    const { service, stripe } = makeSweep()
    const expired = await stalePending(stripe)
    stripe.expire(expired.sessionId)
    const open = await stalePending(stripe)
    const unpaid = await stalePending(stripe)
    stripe.completeUnpaid(unpaid.sessionId)
    const mismatch = await stalePending(stripe)
    stripe.pay(mismatch.sessionId)
    stripe.sessions.get(mismatch.sessionId)!.amountSubtotal = 1

    const result = await service.sweep()

    await Promise.all([expired, open, unpaid, mismatch].map(({ payment }) => payment.refresh()))
    assert.equal(expired.payment.status, PAYMENT_STATUSES.CANCELED)
    assert.equal(open.payment.status, PAYMENT_STATUSES.PENDING)
    assert.equal(unpaid.payment.status, PAYMENT_STATUSES.PENDING)
    assert.equal(mismatch.payment.status, PAYMENT_STATUSES.PENDING)
    assert.lengthOf(captured, 1)
    assert.deepInclude(result, { checked: 4, settled: 0, canceled: 1 })
    assert.lengthOf(stripe.expireRequests, 0)
  })

  test('sans id de session : retrouvée chez Stripe et réglée, ou annulé si aucune n’existe', async ({
    assert,
  }) => {
    const { service, stripe } = makeSweep()
    const lost = await stalePending(stripe, { attached: false })
    stripe.pay(lost.sessionId)
    const never = await stalePending(stripe, { attached: false })
    stripe.sessions.delete(never.sessionId)

    await service.sweep()

    await lost.payment.refresh()
    await never.payment.refresh()
    assert.equal(lost.payment.status, PAYMENT_STATUSES.PAID)
    assert.equal(lost.payment.stripeCheckoutSessionId, lost.sessionId)
    assert.equal(never.payment.status, PAYMENT_STATUSES.CANCELED)
  })

  test('session enregistrée mais inconnue de Stripe : rien n’est annulé, anomalie signalée', async ({
    assert,
  }) => {
    const { service, stripe } = makeSweep()
    const { payment, sessionId } = await stalePending(stripe)
    stripe.sessions.delete(sessionId)

    const result = await service.sweep()

    await payment.refresh()
    assert.equal(payment.status, PAYMENT_STATUSES.PENDING)
    assert.equal(result.failed, 1)
    assert.lengthOf(captured, 1)
  })

  test('Stripe injoignable : aucun statut ne change, arrêt après trois échecs', async ({
    assert,
  }) => {
    const { service, stripe } = makeSweep()
    const stale = []
    for (const attached of [true, false, true, true]) {
      stale.push(await stalePending(stripe, { attached }))
    }
    stripe.down = true

    const result = await service.sweep()

    await Promise.all(stale.map(({ payment }) => payment.refresh()))
    assert.isTrue(stale.every(({ payment }) => payment.status === PAYMENT_STATUSES.PENDING))
    assert.deepInclude(result, { checked: 0, failed: 3 })
    assert.lengthOf(captured, 3)
  })

  test('récent, manuel ou déjà vu : ignoré ; lot borné, les plus anciens d’abord', async ({
    assert,
  }) => {
    const { service, stripe } = makeSweep()
    const recent = await stalePending(stripe)
    await age(recent.payment, DateTime.now().minus({ minutes: 45 }))
    const newer = await stalePending(stripe)
    const older = await stalePending(stripe)
    await age(older.payment, DateTime.now().minus({ hours: 10 }))
    const all = [recent, newer, older]
    for (const { sessionId } of all) stripe.expire(sessionId)

    assert.deepInclude(await service.sweep(DateTime.now(), 1), { checked: 1 })
    await Promise.all(all.map(({ payment }) => payment.refresh()))
    assert.equal(older.payment.status, PAYMENT_STATUSES.CANCELED)
    assert.equal(newer.payment.status, PAYMENT_STATUSES.PENDING)

    assert.deepInclude(await service.sweep(), { checked: 1 })
    assert.deepInclude(await service.sweep(), { checked: 0 })
    await recent.payment.refresh()
    assert.equal(recent.payment.status, PAYMENT_STATUSES.PENDING)
  })
})

test.group('StalePaymentsService — effets du déblocage (#212)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    const previous = setErrorReporter({ capture: () => {} })
    return () => {
      setErrorReporter(previous)
    }
  })

  async function paidWithoutEffects(values: Partial<CandidatePayment> = {}) {
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const payment = await CandidatePaymentFactory.merge({
      employeeId: employee.id,
      userId: user.id,
      organizationId: employee.organizationId,
    })
      .apply('paid')
      .create()
    await payment.merge({ paidAt: HOURS_AGO(), unlockEffectsAt: null, ...values }).save()
    return { employee, payment: await age(payment) }
  }

  test('droit ouvert sans effets, attribution manuelle comprise : repris une seule fois', async ({
    assert,
  }) => {
    const { service, entitlements } = makeSweep()
    const { payment } = await paidWithoutEffects()
    const { employee } = await createB2cCandidate()
    entitlements.failNext = true
    const manual = await entitlements.grantManual(employee, await createSuperAdmin())
    await manual.refresh()
    assert.isNull(manual.unlockEffectsAt)
    await CandidatePayment.query().where('id', manual.id).update({ paidAt: HOURS_AGO().toSQL() })
    await age(manual)

    assert.deepInclude(await service.sweep(), { effectsReplayed: 2 })
    assert.deepInclude(await service.sweep(DateTime.now().plus({ hours: 1 })), {
      effectsReplayed: 0,
    })

    assert.sameMembers(entitlements.unlocked, [payment.id, manual.id])
    await payment.refresh()
    assert.isNotNull(payment.unlockEffectsAt)
  })

  test('retiré, trop récent ou candidat supprimé : rien n’est repris', async ({ assert }) => {
    const { service, entitlements } = makeSweep()
    await paidWithoutEffects({
      revokedAt: DateTime.now(),
      revokeReason: DUPLICATE_PAYMENT_REVOKE_REASON,
    })
    await paidWithoutEffects({ paidAt: DateTime.now().minus({ minutes: 5 }) })
    const deleted = await paidWithoutEffects()
    await deleted.employee.merge({ deletedAt: DateTime.now() }).save()

    assert.deepInclude(await service.sweep(), { effectsReplayed: 0 })
    assert.lengthOf(entitlements.unlocked, 0)
  })

  test('échec : signalé, repris au passage suivant', async ({ assert }) => {
    const { service, entitlements } = makeSweep()
    const { payment } = await paidWithoutEffects()
    entitlements.failNext = true

    assert.deepInclude(await service.sweep(), { effectsReplayed: 0, failed: 1 })
    await payment.refresh()
    assert.isNull(payment.unlockEffectsAt)

    const later = DateTime.now().plus({ hours: 1 })
    assert.deepInclude(await service.sweep(later), { effectsReplayed: 1 })
    assert.deepEqual(entitlements.unlocked, [payment.id])
  })
})
