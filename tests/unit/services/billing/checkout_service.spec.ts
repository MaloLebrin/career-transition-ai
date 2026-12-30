import { makeEntitlements } from '#tests/support/entitlements'
import billingConfig from '#config/billing'
import { CandidatePaymentFactory } from '#database/factories/candidate_payment_factory'
import {
  CheckoutProcessingError,
  CheckoutSessionNotFoundError,
  EmailNotVerifiedError,
  EntitlementAlreadyGrantedError,
  PaymentsDisabledError,
} from '#exceptions/billing_errors'
import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import CandidatePayment from '#models/candidate_payment'
import { CheckoutService } from '#services/billing/checkout_service'
import { PaymentsService } from '#services/billing/payments_service'
import { PromotionCodesService } from '#services/billing/promotion_codes_service'
import { EntitlementsService } from '#services/entitlements_service'
import { setErrorReporter, type ErrorContext } from '#services/error_tracking_service'
import {
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  RESULTS_PRODUCT_NAME,
} from '#shared/constants/billing'
import { TERMS_VERSION } from '#shared/constants/legal'
import { createAdvisor, createB2cCandidate, createCandidate } from '#tests/support/actors'
import { FakeStripeGateway } from '#tests/support/fake_stripe'
import { withEnv } from '#tests/utils/env'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

function makeService() {
  const stripe = new FakeStripeGateway()
  const entitlements = makeEntitlements()
  return {
    stripe,
    service: new CheckoutService(
      stripe,
      entitlements,
      new PaymentsService(entitlements),
      new PromotionCodesService(stripe)
    ),
    entitlements,
  }
}

/** `paymentsEnabled` est lu sur l'objet de config : on le bascule le temps du test. */
async function withPayments<T>(enabled: boolean, run: () => Promise<T>): Promise<T> {
  const previous = billingConfig.paymentsEnabled
  billingConfig.paymentsEnabled = enabled
  try {
    return await run()
  } finally {
    billingConfig.paymentsEnabled = previous
  }
}

test.group('CheckoutService.start (#102)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('crée un paiement pending, une session Stripe et renvoie son URL', async ({ assert }) => {
    const { service, stripe } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })

    const result = await withEnv({ APP_URL: 'https://app.example.test/' }, () =>
      withPayments(true, () => service.start(user))
    )

    assert.match(result.url, /^https:\/\/checkout\.stripe\.test\/pay\/cs_test_fake_/)
    const payment = await CandidatePayment.findOrFail(result.paymentId)
    assert.equal(payment.employeeId, employee.id)
    assert.equal(payment.userId, user.id)
    assert.equal(payment.organizationId, employee.organizationId)
    assert.equal(payment.provider, PAYMENT_PROVIDERS.STRIPE)
    assert.equal(payment.status, PAYMENT_STATUSES.PENDING)
    assert.equal(payment.amountCents, billingConfig.resultsPriceCents)
    assert.equal(payment.currency, billingConfig.currency)
    assert.equal(payment.stripeCheckoutSessionId, stripe.lastSessionId())
    assert.isNotNull(payment.withdrawalWaivedAt)

    assert.lengthOf(stripe.created, 1)
    const [input] = stripe.created
    assert.equal(input.paymentId, payment.id)
    assert.equal(input.employeeId, employee.id)
    assert.equal(input.customerEmail, user.email)
    assert.equal(input.productName, RESULTS_PRODUCT_NAME)
    assert.equal(
      input.successUrl,
      'https://app.example.test/dashboard/candidat/billing/success?session_id={CHECKOUT_SESSION_ID}'
    )
    assert.equal(input.cancelUrl, 'https://app.example.test/dashboard/candidat/billing/cancel')
    assert.notInclude(JSON.stringify(input), user.name)
  })

  test('réutilise le pending dont la session Stripe est ouverte (pas de nouveau paiement)', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })

    const first = await withPayments(true, () => service.start(user))
    const second = await withPayments(true, () => service.start(user))

    assert.deepEqual(second, first)
    assert.lengthOf(stripe.created, 1)
    assert.lengthOf(await CandidatePayment.query().where('employeeId', employee.id), 1)
  })

  test('session déjà réglée avec un code promo (#139) : règlement enregistré puis 409', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true })
    const first = await withPayments(true, () => service.start(user))
    stripe.promotionCodes.set('promo_test_20', 'BIENVENUE20')
    stripe.pay(stripe.lastSessionId()!, { discountCents: 980, promotionCodeId: 'promo_test_20' })

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), EntitlementAlreadyGrantedError)
    )
    const payment = await CandidatePayment.findOrFail(first.paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
    assert.equal(payment.amountCents, billingConfig.resultsPriceCents - 980)
    assert.equal(payment.promoCode, 'BIENVENUE20')
    assert.lengthOf(stripe.created, 1)
  })

  test('session déjà réglée par un code à 100 % (#139) : réglée à 0 € puis 409 ; session réglée incohérente : signalée, laissée telle quelle, sans nouvelle session (#211)', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true })
    const first = await withPayments(true, () => service.start(user))
    stripe.promotionCodes.set('promo_free', 'OFFERT100')
    stripe.pay(stripe.lastSessionId()!, {
      discountCents: billingConfig.resultsPriceCents,
      promotionCodeId: 'promo_free',
    })

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), EntitlementAlreadyGrantedError)
    )
    const payment = await CandidatePayment.findOrFail(first.paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
    assert.equal(payment.amountCents, 0)
    assert.equal(payment.discountCents, billingConfig.resultsPriceCents)
    assert.equal(payment.promoCode, 'OFFERT100')
    assert.isNull(payment.stripePaymentIntentId)

    // Autre particulier : session réglée chez Stripe mais à un autre prix catalogue → pas de règlement local.
    const other = await createB2cCandidate({ emailVerified: true })
    const otherStart = await withPayments(true, () => service.start(other.user))
    stripe.pay(stripe.lastSessionId()!)
    stripe.sessions.get(stripe.lastSessionId()!)!.amountSubtotal = 100
    const reported: ErrorContext[] = []
    const previous = setErrorReporter({ capture: (_error, context) => reported.push(context) })
    const createdBefore = stripe.created.length
    try {
      await withPayments(true, () =>
        assert.rejects(() => service.start(other.user), CheckoutProcessingError)
      )
    } finally {
      setErrorReporter(previous)
    }
    assert.equal(reported[0].tags?.step, 'mismatch')
    assert.lengthOf(stripe.created, createdBefore)
    const stale = await CandidatePayment.findOrFail(otherStart.paymentId)
    assert.equal(stale.status, PAYMENT_STATUSES.PENDING)
  })

  test('session expirée : l’ancien pending est annulé et une nouvelle session créée', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const first = await withPayments(true, () => service.start(user))
    stripe.expire(stripe.lastSessionId()!)

    const second = await withPayments(true, () => service.start(user))

    assert.notEqual(second.paymentId, first.paymentId)
    const old = await CandidatePayment.findOrFail(first.paymentId)
    assert.equal(old.status, PAYMENT_STATUSES.CANCELED)
    const pending = await CandidatePayment.query()
      .where('employeeId', employee.id)
      .where('status', PAYMENT_STATUSES.PENDING)
    assert.lengthOf(pending, 1)
  })

  test('Stripe en panne : pas de pending orphelin (failed), l’erreur remonte', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    stripe.failNextCreate = true

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), 'FakeStripeGateway : panne simulée')
    )

    const payments = await CandidatePayment.query().where('employeeId', employee.id)
    assert.lengthOf(payments, 1)
    assert.equal(payments[0].status, PAYMENT_STATUSES.FAILED)
  })

  test('refuse quand le paiement est désactivé (503), sans rien créer', async ({ assert }) => {
    const { service, stripe } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true })

    await withPayments(false, () =>
      assert.rejects(() => service.start(user), PaymentsDisabledError)
    )
    assert.lengthOf(await CandidatePayment.all(), 0)
    assert.lengthOf(stripe.created, 0)
  })

  test('refuse un e-mail non vérifié (403)', async ({ assert }) => {
    const { service } = makeService()
    const { user } = await createB2cCandidate()

    await withPayments(true, () => assert.rejects(() => service.start(user), EmailNotVerifiedError))
    assert.lengthOf(await CandidatePayment.all(), 0)
  })

  test('refuse un particulier déjà payé (409)', async ({ assert }) => {
    const { service } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true, paid: true })

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), EntitlementAlreadyGrantedError)
    )
  })

  test('refuse un candidat B2B et un conseiller (404)', async ({ assert }) => {
    const { service } = makeService()
    const { user: b2b } = await createCandidate()
    const advisor = await createAdvisor()

    await withPayments(true, async () => {
      await assert.rejects(() => service.start(b2b), CandidateProfileNotFoundError)
      await assert.rejects(() => service.start(advisor), CandidateProfileNotFoundError)
    })
  })
})

test.group('CheckoutService.start — sessions en cours ou abandonnées (#211)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  /** Particulier avec un paiement `pending` par id de session, du plus ancien au plus récent. */
  async function candidateWithPending(stripe: FakeStripeGateway, count: number) {
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const payments: CandidatePayment[] = []
    for (let i = 0; i < count; i++) {
      const payment = await CandidatePaymentFactory.merge({
        employeeId: employee.id,
        userId: user.id,
        organizationId: employee.organizationId,
        amountCents: billingConfig.resultsPriceCents,
      }).create()
      const session = await stripe.createCheckoutSession({
        paymentId: payment.id,
        employeeId: employee.id,
        amountCents: payment.amountCents,
        currency: payment.currency,
        productName: RESULTS_PRODUCT_NAME,
        customerEmail: user.email,
        successUrl: 'https://app.example.test/success',
        cancelUrl: 'https://app.example.test/cancel',
      })
      payment.stripeCheckoutSessionId = session.id
      await payment.save()
      payments.push(payment)
    }
    stripe.created.length = 0
    return { user, employee, payments }
  }

  test('session complete en attente de règlement : la ligne reste pending, aucune nouvelle session', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, employee, payments } = await candidateWithPending(stripe, 1)
    stripe.completeUnpaid(payments[0].stripeCheckoutSessionId!)

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), CheckoutProcessingError)
    )

    const rows = await CandidatePayment.query().where('employeeId', employee.id)
    assert.lengthOf(rows, 1)
    assert.equal(rows[0].status, PAYMENT_STATUSES.PENDING)
    assert.lengthOf(stripe.created, 0)
    assert.lengthOf(stripe.expireRequests, 0)
  })

  test('session en attente de règlement et autre session ouverte : l’ouverte est expirée, jamais proposée', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, payments } = await candidateWithPending(stripe, 2)
    const [deferred, open] = payments
    stripe.completeUnpaid(deferred.stripeCheckoutSessionId!)

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), CheckoutProcessingError)
    )

    await deferred.refresh()
    await open.refresh()
    assert.equal(deferred.status, PAYMENT_STATUSES.PENDING)
    assert.equal(open.status, PAYMENT_STATUSES.CANCELED)
    assert.deepEqual(stripe.expireRequests, [open.stripeCheckoutSessionId])
    assert.lengthOf(stripe.created, 0)
  })

  test('session ouverte en trop : expirée chez Stripe avant d’être annulée, la plus récente est réutilisée', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, payments } = await candidateWithPending(stripe, 2)
    const [older, latest] = payments

    const result = await withPayments(true, () => service.start(user))

    assert.equal(result.paymentId, latest.id)
    assert.deepEqual(stripe.expireRequests, [older.stripeCheckoutSessionId])
    assert.equal(stripe.sessions.get(older.stripeCheckoutSessionId!)?.status, 'expired')
    await older.refresh()
    assert.equal(older.status, PAYMENT_STATUSES.CANCELED)
  })

  test('expiration refusée car la session vient d’être payée : règlement enregistré, jamais annulé', async ({
    assert,
  }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee, payments } = await candidateWithPending(stripe, 2)
    const [older, latest] = payments
    stripe.beforeExpire = (sessionId) => {
      if (sessionId === older.stripeCheckoutSessionId) stripe.pay(sessionId)
    }

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), EntitlementAlreadyGrantedError)
    )

    await older.refresh()
    await latest.refresh()
    assert.equal(older.status, PAYMENT_STATUSES.PAID)
    assert.isTrue(await entitlements.hasResultsAccess(employee.id))
    // L'autre page de paiement ne doit plus pouvoir encaisser.
    assert.equal(latest.status, PAYMENT_STATUSES.CANCELED)
    assert.equal(stripe.sessions.get(latest.stripeCheckoutSessionId!)?.status, 'expired')
  })

  test('panne de Stripe à l’expiration : la ligne reste pending et l’erreur remonte', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, payments } = await candidateWithPending(stripe, 2)
    stripe.failNextExpire = true

    await withPayments(true, () =>
      assert.rejects(() => service.start(user), 'FakeStripeGateway : panne simulée (expiration)')
    )

    await payments[0].refresh()
    assert.equal(payments[0].status, PAYMENT_STATUSES.PENDING)
    assert.lengthOf(stripe.created, 0)
  })

  test('deux sessions réglées : un droit, l’autre paiement est signalé en doublon', async ({
    assert,
  }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee, payments } = await candidateWithPending(stripe, 2)
    payments.map((payment) => stripe.pay(payment.stripeCheckoutSessionId!))
    const reported: ErrorContext[] = []
    const previous = setErrorReporter({ capture: (_error, context) => reported.push(context) })

    try {
      await withPayments(true, () =>
        assert.rejects(() => service.start(user), EntitlementAlreadyGrantedError)
      )
    } finally {
      setErrorReporter(previous)
    }

    const rows = await CandidatePayment.query().where('employeeId', employee.id)
    assert.isTrue(rows.every((row) => row.status === PAYMENT_STATUSES.PAID))
    assert.lengthOf(
      rows.filter((row) => row.grantsAccess),
      1
    )
    assert.isTrue(await entitlements.hasResultsAccess(employee.id))
    assert.deepEqual(
      reported.map((context) => context.tags?.step),
      ['duplicate_paid']
    )
  })
})

test.group('CheckoutService.reconcile (#102)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('session payée chez Stripe : marque le paiement payé et ouvre le droit', async ({
    assert,
  }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    const sessionId = stripe.lastSessionId()!
    stripe.pay(sessionId)

    const result = await service.reconcile(user, sessionId)

    assert.deepEqual(result, { paymentId, state: 'paid' })
    const payment = await CandidatePayment.findOrFail(paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
    assert.match(payment.stripePaymentIntentId ?? '', /^pi_test_fake_/)
    assert.isTrue(await entitlements.hasResultsAccess(employee.id))
    // Relu une fois chez Stripe ; une seconde réconciliation ne relit rien.
    assert.deepEqual(stripe.retrieved, [sessionId])
    assert.deepEqual(await service.reconcile(user, sessionId), { paymentId, state: 'paid' })
    assert.deepEqual(stripe.retrieved, [sessionId])
  })

  test('session encore impayée : rien ne change', async ({ assert }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))

    const result = await service.reconcile(user, stripe.lastSessionId()!)

    assert.deepEqual(result, { paymentId, state: 'incomplete' })
    assert.isFalse(await entitlements.hasResultsAccess(employee.id))
  })

  test('paiement révoqué ou remboursé : la ligne locale fait foi ; annulé : Stripe relu (#212)', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const make = (state: 'revoked' | 'refunded' | 'pending', sessionId: string) =>
      CandidatePaymentFactory.merge({
        employeeId: employee.id,
        userId: user.id,
        organizationId: employee.organizationId,
        stripeCheckoutSessionId: sessionId,
      })
        .apply(state)
        .create()
    const revoked = await make('revoked', 'cs_revoked')
    const refunded = await make('refunded', 'cs_refunded')
    const canceled = await make('pending', 'cs_canceled')
    canceled.status = PAYMENT_STATUSES.CANCELED
    await canceled.save()

    assert.deepEqual(await service.reconcile(user, 'cs_revoked'), {
      paymentId: revoked.id,
      state: 'revoked',
    })
    assert.deepEqual(await service.reconcile(user, 'cs_refunded'), {
      paymentId: refunded.id,
      state: 'refunded',
    })
    assert.lengthOf(stripe.retrieved, 0)
    assert.deepEqual(await service.reconcile(user, 'cs_canceled'), {
      paymentId: canceled.id,
      state: 'canceled',
    })
    assert.deepEqual(stripe.retrieved, ['cs_canceled'])
  })

  test('annulé ou en échec localement mais réglé chez Stripe (#212) : débloqué, jamais « réessayez »', async ({
    assert,
  }) => {
    const statuses = [PAYMENT_STATUSES.CANCELED, PAYMENT_STATUSES.FAILED]
    const { service, stripe } = makeService()
    for (const status of statuses) {
      const { user } = await createB2cCandidate({ emailVerified: true })
      const { paymentId } = await withPayments(true, () => service.start(user))
      const sessionId = stripe.lastSessionId()!
      stripe.pay(sessionId)
      await CandidatePayment.query().where('id', paymentId).update({ status })

      assert.deepEqual(await service.reconcile(user, sessionId), { paymentId, state: 'paid' })
    }
  })

  test('annulé localement mais validé, règlement attendu (#212) : en cours, pas « réessayez »', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    const sessionId = stripe.lastSessionId()!
    stripe.completeUnpaid(sessionId)
    await CandidatePayment.query()
      .where('id', paymentId)
      .update({ status: PAYMENT_STATUSES.CANCELED })

    assert.deepEqual(await service.reconcile(user, sessionId), { paymentId, state: 'processing' })
  })

  test('Stripe injoignable au retour (#212) : en cours, erreur signalée, ligne intacte', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    stripe.down = true
    const captured: unknown[] = []
    const previous = setErrorReporter({ capture: (error) => void captured.push(error) })

    try {
      assert.deepEqual(await service.reconcile(user, stripe.lastSessionId()!), {
        paymentId,
        state: 'processing',
      })
    } finally {
      setErrorReporter(previous)
    }
    assert.lengthOf(captured, 1)
    const payment = await CandidatePayment.findOrFail(paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PENDING)
  })

  test('session payée mais prix catalogue (sous-total) différent : rien n’est débloqué', async ({
    assert,
  }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    const sessionId = stripe.lastSessionId()!
    stripe.pay(sessionId)
    const session = stripe.sessions.get(sessionId)!
    session.amountSubtotal = 100
    session.amountTotal = 100

    assert.deepEqual(await service.reconcile(user, sessionId), { paymentId, state: 'inconsistent' })

    const payment = await CandidatePayment.findOrFail(paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PENDING)
    assert.isFalse(await entitlements.hasResultsAccess(employee.id))
  })

  test('code promo (#139) : session remisée → payé, montant encaissé, remise, code et libellé enregistrés', async ({
    assert,
  }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    const sessionId = stripe.lastSessionId()!
    stripe.promotionCodes.set('promo_test_20', 'BIENVENUE20')
    stripe.pay(sessionId, { discountCents: 980, promotionCodeId: 'promo_test_20' })

    const result = await service.reconcile(user, sessionId)

    assert.deepEqual(result, { paymentId, state: 'paid' })
    const payment = await CandidatePayment.findOrFail(paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
    assert.equal(payment.amountCents, billingConfig.resultsPriceCents - 980)
    assert.equal(payment.discountCents, 980)
    assert.equal(payment.promoCode, 'BIENVENUE20')
    assert.equal(payment.stripePromotionCodeId, 'promo_test_20')
    assert.equal(payment.grossAmountCents, billingConfig.resultsPriceCents)
    assert.match(payment.stripePaymentIntentId ?? '', /^pi_test_fake_/)
    assert.isTrue(await entitlements.hasResultsAccess(employee.id))
    assert.deepEqual(stripe.retrievedPromotionCodes, ['promo_test_20'])
  })

  test('code promo à 100 % (#139) : no_payment_required → payé à 0 €, sans PaymentIntent', async ({
    assert,
  }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    const sessionId = stripe.lastSessionId()!
    stripe.promotionCodes.set('promo_free', 'OFFERT100')
    stripe.pay(sessionId, {
      discountCents: billingConfig.resultsPriceCents,
      promotionCodeId: 'promo_free',
    })

    const result = await service.reconcile(user, sessionId)

    assert.deepEqual(result, { paymentId, state: 'paid' })
    const payment = await CandidatePayment.findOrFail(paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
    assert.equal(payment.amountCents, 0)
    assert.equal(payment.discountCents, billingConfig.resultsPriceCents)
    assert.equal(payment.promoCode, 'OFFERT100')
    assert.isNull(payment.stripePaymentIntentId)
    assert.isTrue(payment.grantsAccess)
    assert.isTrue(await entitlements.hasResultsAccess(employee.id))
  })

  test('code promo (#139) : libellé introuvable ou Stripe en panne → payé quand même, code null, id conservé', async ({
    assert,
  }) => {
    const { service, stripe } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    const sessionId = stripe.lastSessionId()!
    stripe.pay(sessionId, { discountCents: 980, promotionCodeId: 'promo_gone' })
    stripe.failNextPromotionCodeRetrieve = true
    const previous = setErrorReporter({ capture: () => {} })

    try {
      assert.deepEqual(await service.reconcile(user, sessionId), { paymentId, state: 'paid' })
    } finally {
      setErrorReporter(previous)
    }
    const payment = await CandidatePayment.findOrFail(paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
    assert.isNull(payment.promoCode)
    assert.equal(payment.stripePromotionCodeId, 'promo_gone')
    assert.equal(payment.discountCents, 980)
  })

  test('code promo (#139) : sous-total différent du prix catalogue → rien n’est débloqué', async ({
    assert,
  }) => {
    const { service, stripe, entitlements } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const { paymentId } = await withPayments(true, () => service.start(user))
    const sessionId = stripe.lastSessionId()!
    stripe.pay(sessionId, { discountCents: 980, promotionCodeId: 'promo_test_20' })
    stripe.sessions.get(sessionId)!.amountSubtotal = 4800
    const previous = setErrorReporter({ capture: () => {} })

    try {
      assert.deepEqual(await service.reconcile(user, sessionId), {
        paymentId,
        state: 'inconsistent',
      })
    } finally {
      setErrorReporter(previous)
    }
    const payment = await CandidatePayment.findOrFail(paymentId)
    assert.equal(payment.status, PAYMENT_STATUSES.PENDING)
    assert.isFalse(await entitlements.hasResultsAccess(employee.id))
  })

  test('session inconnue, ou d’un autre particulier : 404', async ({ assert }) => {
    const { service, stripe } = makeService()
    const { user } = await createB2cCandidate({ emailVerified: true })
    const other = await createB2cCandidate({ emailVerified: true })
    await withPayments(true, () => service.start(other.user))
    const othersSession = stripe.lastSessionId()!
    stripe.pay(othersSession)

    await assert.rejects(
      () => service.reconcile(user, 'cs_test_unknown'),
      CheckoutSessionNotFoundError
    )
    await assert.rejects(() => service.reconcile(user, othersSession), CheckoutSessionNotFoundError)
    const payment = await CandidatePayment.query()
      .where('stripeCheckoutSessionId', othersSession)
      .firstOrFail()
    assert.equal(payment.status, PAYMENT_STATUSES.PENDING)
  })

  test('paiement disparu chez Stripe (session supprimée) : 404', async ({ assert }) => {
    const { service } = makeService()
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    await CandidatePaymentFactory.merge({
      employeeId: employee.id,
      userId: user.id,
      organizationId: employee.organizationId,
      stripeCheckoutSessionId: 'cs_test_orphan',
    }).create()

    await assert.rejects(
      () => service.reconcile(user, 'cs_test_orphan'),
      CheckoutSessionNotFoundError
    )
  })
})

test.group('CheckoutService.offerFor (#102)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('décrit l’offre pour le particulier connecté', async ({ assert }) => {
    const { service } = makeService()
    const unpaid = await createB2cCandidate()
    const paid = await createB2cCandidate({ emailVerified: true, paid: true })

    const offer = await service.offerFor(unpaid.user)
    assert.deepEqual(offer, {
      hasPaidAccess: false,
      emailVerified: false,
      paymentsEnabled: billingConfig.paymentsEnabled,
      priceCents: billingConfig.resultsPriceCents,
      currency: billingConfig.currency,
      termsVersion: TERMS_VERSION,
    })
    const paidOffer = await service.offerFor(paid.user)
    assert.isTrue(paidOffer.hasPaidAccess)
    assert.isTrue(paidOffer.emailVerified)
    const { user: b2b } = await createCandidate()
    await assert.rejects(() => service.offerFor(b2b), CandidateProfileNotFoundError)
  })
})
