import billingConfig from '#config/billing'
import { CandidatePaymentFactory } from '#database/factories/candidate_payment_factory'
import { CheckoutStartingError, EntitlementAlreadyGrantedError } from '#exceptions/billing_errors'
import CandidatePayment from '#models/candidate_payment'
import type Employee from '#models/employee'
import { CheckoutService } from '#services/billing/checkout_service'
import { PaymentsService } from '#services/billing/payments_service'
import { StripeWebhooksService } from '#services/billing/stripe_webhooks_service'
import { StalePaymentsService } from '#services/billing/stale_payments_service'
import { EntitlementsService } from '#services/entitlements_service'
import { setErrorReporter, type ErrorContext } from '#services/error_tracking_service'
import {
  DUPLICATE_PAYMENT_REVOKE_REASON,
  PAYMENT_STATUSES,
  STRIPE_WEBHOOK_EVENTS,
} from '#shared/constants/billing'
import { createB2cCandidate } from '#tests/support/actors'
import { testNotifications } from '#tests/support/entitlements'
import {
  FAKE_STRIPE_SIGNATURE,
  type FakeStripeGateway,
  fakeStripeEvent,
  restoreStripe,
  swapFakeStripe,
} from '#tests/support/fake_stripe'
import { truncateDb } from '#tests/utils/db'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { setTimeout as wait } from 'node:timers/promises'

/**
 * Courses sur le paiement du forfait (#211) : double clic sur « Payer »,
 * webhook et retour navigateur simultanés, deux encaissements simultanés.
 * Suite `functional` : chaque appel prend sa propre connexion.
 */
class SpyEntitlements extends EntitlementsService {
  unlocked: number[] = []
  async unlockResults(_employee: Employee, payment: CandidatePayment) {
    // Mise en file lente : laisse à l'autre chemin le temps d'arriver.
    await wait(50)
    this.unlocked.push(payment.id)
  }
}

let stripe: FakeStripeGateway
let spy: SpyEntitlements

test.group('Concurrence — paiement du forfait (#211)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    stripe = swapFakeStripe()
    spy = new SpyEntitlements(testNotifications())
    app.container.swap(EntitlementsService, () => spy)
    const previous = billingConfig.paymentsEnabled
    billingConfig.paymentsEnabled = true
    return () => {
      billingConfig.paymentsEnabled = previous
      app.container.restore(EntitlementsService)
      restoreStripe()
    }
  })

  test('deux balayages simultanés (#212) : un paiement réglé, un droit repris, une seule fois chacun', async ({
    assert,
  }) => {
    const settled = await createB2cCandidate({ emailVerified: true })
    const checkout = await app.container.make(CheckoutService)
    const { paymentId } = await checkout.start(settled.user)
    stripe.pay(stripe.lastSessionId()!)
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const missed = await CandidatePaymentFactory.merge({
      employeeId: employee.id,
      userId: user.id,
      organizationId: employee.organizationId,
    })
      .apply('paid')
      .create()
    const longAgo = DateTime.now().minus({ hours: 3 }).toSQL()
    await CandidatePayment.query().update({ createdAt: longAgo, updatedAt: longAgo })
    await CandidatePayment.query()
      .where('id', missed.id)
      .update({ paidAt: longAgo, unlockEffectsAt: null })
    const sweeps = await Promise.all([1, 2].map(() => app.container.make(StalePaymentsService)))

    const results = await Promise.all(sweeps.map((service) => service.sweep()))

    assert.sameMembers(spy.unlocked, [paymentId, missed.id])
    assert.equal(results[0].checked + results[1].checked, 1)
    assert.equal(results[0].effectsReplayed + results[1].effectsReplayed, 1)
  })

  test('double clic sur « Payer » : une seule session, la même page pour les deux', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    // Création lente côté Stripe : le second clic arrive avant que la session existe.
    const create = stripe.createCheckoutSession.bind(stripe)
    stripe.createCheckoutSession = async (input) => {
      await wait(150)
      return create(input)
    }
    const checkout = await app.container.make(CheckoutService)

    const [first, second] = await Promise.all([checkout.start(user), checkout.start(user)])

    assert.deepEqual(first, second)
    assert.lengthOf(stripe.created, 1)
    assert.lengthOf(await CandidatePayment.query().where('employeeId', employee.id), 1)
  })

  test('premier départ qui n’aboutit pas à temps : le second est refusé, sans seconde session', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    await CandidatePaymentFactory.merge({
      employeeId: employee.id,
      userId: user.id,
      organizationId: employee.organizationId,
      stripeCheckoutSessionId: null,
    }).create()
    const checkout = await app.container.make(CheckoutService)
    checkout.concurrentStartTimeoutMs = 200

    await assert.rejects(() => checkout.start(user), CheckoutStartingError)

    assert.lengthOf(stripe.created, 0)
  })

  test('webhook, retour navigateur et nouveau clic simultanés : un seul déblocage', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const checkout = await app.container.make(CheckoutService)
    const webhooks = await app.container.make(StripeWebhooksService)
    const { paymentId } = await checkout.start(user)
    const sessionId = stripe.lastSessionId()!
    stripe.pay(sessionId)
    const settled = JSON.stringify(
      fakeStripeEvent(STRIPE_WEBHOOK_EVENTS.CHECKOUT_COMPLETED, {
        id: sessionId,
        client_reference_id: String(paymentId),
        payment_status: 'paid',
        payment_intent: 'pi_race',
      })
    )

    const [webhook, reconciled, restarted] = await Promise.allSettled([
      webhooks.handle(settled, FAKE_STRIPE_SIGNATURE),
      checkout.reconcile(user, sessionId),
      checkout.start(user),
    ])

    assert.equal(webhook.status, 'fulfilled')
    assert.deepEqual(reconciled, { status: 'fulfilled', value: { paymentId, state: 'paid' } })
    assert.equal(restarted.status, 'rejected')
    assert.instanceOf((restarted as PromiseRejectedResult).reason, EntitlementAlreadyGrantedError)
    assert.isTrue(await spy.hasResultsAccess(employee.id))
    // Effets du déblocage (analyses IA, notification) : une seule fois (#212).
    assert.deepEqual(spy.unlocked, [paymentId])
    assert.lengthOf(stripe.created, 1)
    assert.lengthOf(await CandidatePayment.query().where('employeeId', employee.id), 1)
  })

  test('deux encaissements simultanés, dont un sur une ligne annulée : un droit, un doublon signalé', async ({
    assert,
  }) => {
    const { employee } = await createB2cCandidate({ emailVerified: true })
    const make = (status: typeof PAYMENT_STATUSES.PENDING | typeof PAYMENT_STATUSES.CANCELED) =>
      CandidatePaymentFactory.merge({
        employeeId: employee.id,
        organizationId: employee.organizationId,
        status,
      }).create()
    const rows = [await make(PAYMENT_STATUSES.CANCELED), await make(PAYMENT_STATUSES.PENDING)]
    const payments = await app.container.make(PaymentsService)
    const reported: ErrorContext[] = []
    const previous = setErrorReporter({ capture: (_error, context) => reported.push(context) })

    try {
      const opened = await Promise.all(
        rows.map((row) => payments.markPaid(row, { paymentIntentId: `pi_${row.id}` }))
      )
      assert.sameMembers(opened, [true, false])
    } finally {
      setErrorReporter(previous)
    }

    const saved = await CandidatePayment.query().where('employeeId', employee.id)
    assert.isTrue(saved.every((row) => row.status === PAYMENT_STATUSES.PAID))
    const duplicates = saved.filter((row) => row.revokeReason === DUPLICATE_PAYMENT_REVOKE_REASON)
    assert.lengthOf(duplicates, 1)
    assert.lengthOf(spy.unlocked, 1)
    assert.deepEqual(
      reported.map((context) => context.tags?.step),
      ['duplicate_paid']
    )
  })
})
