import billingConfig from '#config/billing'
import { CandidatePaymentFactory } from '#database/factories/candidate_payment_factory'
import { CheckoutStartingError, EntitlementAlreadyGrantedError } from '#exceptions/billing_errors'
import CandidatePayment from '#models/candidate_payment'
import type Employee from '#models/employee'
import { CheckoutService } from '#services/billing/checkout_service'
import { PaymentsService } from '#services/billing/payments_service'
import { StripeWebhooksService } from '#services/billing/stripe_webhooks_service'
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
import { setTimeout as wait } from 'node:timers/promises'

/**
 * Courses sur le paiement du forfait (#211) : double clic sur « Payer »,
 * webhook et retour navigateur simultanés, deux encaissements simultanés.
 * Suite `functional` : chaque appel prend sa propre connexion.
 */
class SpyEntitlements extends EntitlementsService {
  unlocked: number[] = []
  async unlockResults(_employee: Employee, payment: CandidatePayment) {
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
    assert.deepEqual(reconciled, { status: 'fulfilled', value: { paymentId, paid: true } })
    assert.equal(restarted.status, 'rejected')
    assert.instanceOf((restarted as PromiseRejectedResult).reason, EntitlementAlreadyGrantedError)
    assert.isTrue(await spy.hasResultsAccess(employee.id))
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
