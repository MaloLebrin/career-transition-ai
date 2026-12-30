import {
  InvalidStripeSignatureError,
  PaymentGatewayNotConfiguredError,
} from '#exceptions/billing_errors'
import { StripePaymentGateway } from '#services/billing/stripe_payment_gateway'
import type { CreateCheckoutSessionInput } from '#shared/types/billing/checkout'
import { withEnv } from '#tests/utils/env'
import stripeConfig from '#config/stripe'
import { test } from '@japa/runner'
import Stripe from 'stripe'

/** Aucun appel réseau : paramètres purs et utilitaires de signature du SDK. */
const INPUT: CreateCheckoutSessionInput = {
  paymentId: 42,
  employeeId: 7,
  amountCents: 4900,
  currency: 'eur',
  productName: 'Forfait',
  customerEmail: 'camille@example.com',
  successUrl:
    'https://app.example.test/dashboard/candidat/billing/success?session_id={CHECKOUT_SESSION_ID}',
  cancelUrl: 'https://app.example.test/dashboard/candidat/billing/cancel',
}

const EVENT = {
  id: 'evt_test_1',
  object: 'event',
  type: 'checkout.session.completed',
  livemode: false,
  data: { object: { id: 'cs_test_1', payment_status: 'paid' } },
}

/** `stripeConfig` est lu au boot : on le surcharge le temps du test. */
function withWebhookSecret<T>(secret: string | null, run: () => T): T {
  const previous = stripeConfig.webhookSecret
  stripeConfig.webhookSecret = secret
  try {
    return run()
  } finally {
    stripeConfig.webhookSecret = previous
  }
}

test.group('StripePaymentGateway.checkoutParams', () => {
  test('session one-shot en français, ids seulement dans metadata, facture activée', ({
    assert,
  }) => {
    const params = StripePaymentGateway.checkoutParams(INPUT)

    assert.equal(params.mode, 'payment')
    assert.equal(params.locale, 'fr')
    assert.equal(params.customer_email, 'camille@example.com')
    assert.equal(params.client_reference_id, '42')
    assert.deepEqual(params.metadata, { paymentId: '42', employeeId: '7' })
    assert.deepEqual(params.line_items, [
      {
        quantity: 1,
        price_data: { currency: 'eur', unit_amount: 4900, product_data: { name: 'Forfait' } },
      },
    ])
    assert.deepEqual(params.invoice_creation, { enabled: true })
    // Codes promo gérés dans Stripe (#139) : champ de saisie sur la page hébergée.
    assert.isTrue(params.allow_promotion_codes)
    // Carte uniquement, comme l'annoncent les CGV (#211) : ni moyen différé, ni Link.
    assert.deepEqual(params.allowed_payment_method_types, ['card'])
    assert.deepEqual(params.wallet_options, { link: { display: 'never' } })
    // Refusé (400) à la création depuis l'API 2026-09-30.endive, épinglée par le SDK.
    assert.notProperty(params, 'payment_method_types')
    assert.equal(params.success_url, INPUT.successUrl)
    assert.equal(params.cancel_url, INPUT.cancelUrl)
    // RGPD : jamais de nom dans ce qui part chez Stripe en dehors du compte client.
    assert.notInclude(JSON.stringify(params), 'Camille')
  })
})

/** Session Stripe minimale telle que `checkout.sessions.retrieve` la renvoie. */
function stripeSession(overrides: Record<string, unknown>): Stripe.Checkout.Session {
  return {
    id: 'cs_test_view',
    object: 'checkout.session',
    payment_status: 'paid',
    payment_intent: 'pi_test_view',
    status: 'complete',
    url: null,
    amount_total: 4900,
    amount_subtotal: 4900,
    currency: 'eur',
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
    discounts: [],
    ...overrides,
  } as unknown as Stripe.Checkout.Session
}

test.group('StripePaymentGateway.sessionView (#139)', () => {
  test('sans code promo : remise 0, aucun code', ({ assert }) => {
    const view = StripePaymentGateway.sessionView(stripeSession({}))

    assert.deepEqual(view, {
      id: 'cs_test_view',
      paymentStatus: 'paid',
      paymentIntentId: 'pi_test_view',
      status: 'complete',
      url: null,
      amountTotal: 4900,
      amountSubtotal: 4900,
      currency: 'eur',
      discountCents: 0,
      promotionCodeId: null,
    })
  })

  test('code promo : remise et id du code lus, intent développé ou non', ({ assert }) => {
    const view = StripePaymentGateway.sessionView(
      stripeSession({
        amount_total: 3920,
        total_details: { amount_discount: 980, amount_shipping: 0, amount_tax: 0 },
        discounts: [{ coupon: 'co_x', promotion_code: 'promo_test_20' }],
        payment_intent: { id: 'pi_expanded' },
      })
    )

    assert.equal(view.amountTotal, 3920)
    assert.equal(view.amountSubtotal, 4900)
    assert.equal(view.discountCents, 980)
    assert.equal(view.promotionCodeId, 'promo_test_20')
    assert.equal(view.paymentIntentId, 'pi_expanded')
  })

  test('code à 100 % : no_payment_required, total 0, sans PaymentIntent ; objet promotion développé', ({
    assert,
  }) => {
    const view = StripePaymentGateway.sessionView(
      stripeSession({
        payment_status: 'no_payment_required',
        payment_intent: null,
        amount_total: 0,
        total_details: null,
        discounts: [{ coupon: 'co_free', promotion_code: { id: 'promo_free', code: 'OFFERT100' } }],
      })
    )

    assert.equal(view.paymentStatus, 'no_payment_required')
    assert.isNull(view.paymentIntentId)
    assert.equal(view.amountTotal, 0)
    // `total_details` absent : la remise est déduite du sous-total.
    assert.equal(view.discountCents, 4900)
    assert.equal(view.promotionCodeId, 'promo_free')
  })
})

test.group('StripePaymentGateway.constructWebhookEvent', () => {
  test('accepte une signature valide et réduit l’événement', ({ assert }) => {
    const payload = JSON.stringify(EVENT)
    const header = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_test',
    })

    const event = withWebhookSecret('whsec_test', () =>
      new StripePaymentGateway().constructWebhookEvent(payload, header)
    )

    assert.equal(event.id, 'evt_test_1')
    assert.equal(event.type, 'checkout.session.completed')
    assert.isFalse(event.livemode)
    assert.equal((event.data.object as { id: string }).id, 'cs_test_1')
  })

  test('refuse une signature pour un autre secret ou un corps modifié', ({ assert }) => {
    const payload = JSON.stringify(EVENT)
    const header = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_other',
    })

    withWebhookSecret('whsec_test', () => {
      assert.throws(
        () => new StripePaymentGateway().constructWebhookEvent(payload, header),
        InvalidStripeSignatureError
      )
      assert.throws(
        () => new StripePaymentGateway().constructWebhookEvent(`${payload} `, 'garbage'),
        InvalidStripeSignatureError
      )
    })
  })

  test('sans STRIPE_WEBHOOK_SECRET : passerelle non configurée', ({ assert }) => {
    withWebhookSecret(null, () => {
      assert.throws(
        () => new StripePaymentGateway().constructWebhookEvent('{}', 'sig'),
        PaymentGatewayNotConfiguredError
      )
    })
  })
})

/** Passerelle réelle dont le client Stripe est remplacé : aucun appel réseau. */
function gatewayWith(sessions: {
  expire?: (id: string) => Promise<unknown>
  retrieve?: (id: string) => Promise<unknown>
  list?: (params: Stripe.Checkout.SessionListParams) => {
    autoPagingToArray: (options: { limit: number }) => Promise<unknown[]>
  }
}) {
  const gateway = new StripePaymentGateway()
  Object.assign(gateway, { client: { checkout: { sessions } } })
  return gateway
}

function invalidRequest(code?: string) {
  return new Stripe.errors.StripeInvalidRequestError({
    type: 'invalid_request_error',
    message: 'refus simulé',
    ...(code ? { code } : {}),
  } as ConstructorParameters<typeof Stripe.errors.StripeInvalidRequestError>[0])
}

test.group('StripePaymentGateway.expireCheckoutSession (#211)', (group) => {
  group.each.setup(() => {
    const previous = stripeConfig.secretKey
    stripeConfig.secretKey = 'sk_test_expire'
    return () => {
      stripeConfig.secretKey = previous
    }
  })

  test('session ouverte : expirée, sans relecture', async ({ assert }) => {
    const calls: string[] = []
    const gateway = gatewayWith({
      expire: async (id) => {
        calls.push(id)
        return stripeSession({ id, status: 'expired', payment_status: 'unpaid' })
      },
    })

    const view = await gateway.expireCheckoutSession('cs_open')

    assert.deepEqual(calls, ['cs_open'])
    assert.equal(view?.status, 'expired')
  })

  test('refus de Stripe car la session vient d’être payée : état réel relu', async ({ assert }) => {
    const gateway = gatewayWith({
      expire: async () => {
        throw invalidRequest()
      },
      retrieve: async (id) => stripeSession({ id, status: 'complete', payment_status: 'paid' }),
    })

    const view = await gateway.expireCheckoutSession('cs_paid')

    assert.equal(view?.status, 'complete')
    assert.equal(view?.paymentStatus, 'paid')
  })

  test('session inconnue : null ; toujours ouverte malgré le refus, ou panne : l’erreur remonte', async ({
    assert,
  }) => {
    const missing = invalidRequest('resource_missing')
    const gone = gatewayWith({
      expire: async () => {
        throw missing
      },
      retrieve: async () => {
        throw missing
      },
    })
    assert.isNull(await gone.expireCheckoutSession('cs_gone'))

    const refused = gatewayWith({
      expire: async () => {
        throw invalidRequest()
      },
      retrieve: async (id) => stripeSession({ id, status: 'open', payment_status: 'unpaid' }),
    })
    await assert.rejects(() => refused.expireCheckoutSession('cs_open'), 'refus simulé')

    const down = gatewayWith({
      expire: async () => {
        throw new Error('réseau indisponible')
      },
    })
    await assert.rejects(() => down.expireCheckoutSession('cs_open'), 'réseau indisponible')
  })
})

test.group('StripePaymentGateway — clé absente', () => {
  test('createCheckoutSession et retrievePromotionCode refusent sans STRIPE_SECRET_KEY, sans appel réseau', async ({
    assert,
  }) => {
    const previous = stripeConfig.secretKey
    stripeConfig.secretKey = null
    try {
      await withEnv({ STRIPE_SECRET_KEY: undefined }, async () => {
        await assert.rejects(
          () => new StripePaymentGateway().createCheckoutSession(INPUT),
          PaymentGatewayNotConfiguredError
        )
        await assert.rejects(
          () => new StripePaymentGateway().retrievePromotionCode('promo_x'),
          PaymentGatewayNotConfiguredError
        )
      })
    } finally {
      stripeConfig.secretKey = previous
    }
  })
})

test.group('StripePaymentGateway.findCheckoutSessionId (#212)', (group) => {
  group.each.setup(() => {
    const previous = stripeConfig.secretKey
    stripeConfig.secretKey = 'sk_test_find'
    return () => {
      stripeConfig.secretKey = previous
    }
  })

  const createdAt = new Date('2026-12-01T10:00:00Z')
  const listing = (sessions: { id: string; client_reference_id: string | null }[]) => {
    const calls: Stripe.Checkout.SessionListParams[] = []
    const gateway = gatewayWith({
      list: (params) => {
        calls.push(params)
        return { autoPagingToArray: async ({ limit }) => sessions.slice(0, limit) }
      },
    })
    return { gateway, calls }
  }

  test('retrouve la session du paiement parmi celles créées autour de la ligne locale', async ({
    assert,
  }) => {
    const { gateway, calls } = listing([
      { id: 'cs_other', client_reference_id: '4' },
      { id: 'cs_none', client_reference_id: null },
      { id: 'cs_found', client_reference_id: '42' },
    ])

    assert.equal(await gateway.findCheckoutSessionId({ paymentId: 42, createdAt }), 'cs_found')
    assert.isNull(await gateway.findCheckoutSessionId({ paymentId: 2, createdAt }))
    const seconds = createdAt.getTime() / 1000
    assert.deepEqual(calls[0].created, { gte: seconds - 300, lte: seconds + 1800 })
  })

  test('liste tronquée : erreur, l’absence n’est pas prouvée', async ({ assert }) => {
    const { gateway } = listing(
      Array.from({ length: 1000 }, (_, index) => ({
        id: `cs_${index}`,
        client_reference_id: null,
      }))
    )

    await assert.rejects(() => gateway.findCheckoutSessionId({ paymentId: 42, createdAt }))
  })
})
