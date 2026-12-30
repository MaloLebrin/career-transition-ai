import stripeConfig from '#config/stripe'
import {
  InvalidStripeSignatureError,
  PaymentGatewayNotConfiguredError,
} from '#exceptions/billing_errors'
import type { PaymentGateway } from '#services/billing/payment_gateway'
import { checkoutDiscountCents, stripeIdOf } from '#shared/helpers/billing/checkout_session'
import type {
  CheckoutSessionRef,
  CreateCheckoutSessionInput,
  FindCheckoutSessionInput,
  PaymentGatewayWebhookEvent,
  RetrievedCheckoutSession,
  RetrievedPromotionCode,
} from '#shared/types/billing/checkout'
import Stripe from 'stripe'

/** Fenêtre de recherche autour de la création de la ligne locale (#212), en secondes. */
const SESSION_SEARCH_BEFORE_SECONDS = 5 * 60
const SESSION_SEARCH_AFTER_SECONDS = 30 * 60
const SESSION_SEARCH_LIMIT = 1000

/**
 * Stripe Checkout hébergé, `mode: payment`, one-shot (#102). Aucun Stripe.js
 * dans le bundle : le navigateur est redirigé vers l'URL de la session, puis
 * revient sur `success_url` ; la confirmation vient de la réconciliation
 * (`CheckoutService.reconcile`) et du webhook (#104). Les codes promo (#139)
 * sont créés dans le tableau de bord Stripe et saisis sur la page hébergée
 * (`allow_promotion_codes`) : l'application ne fait que relire la remise.
 *
 * Résolue via le conteneur (`@inject()`), pour que `swapFakeStripe()` la
 * remplace en test.
 */
export class StripePaymentGateway implements PaymentGateway {
  private client: Stripe | null = null

  /** Paramètres de session, purs : ids seulement dans `metadata`, jamais de nom. */
  static checkoutParams(input: CreateCheckoutSessionInput): Stripe.Checkout.SessionCreateParams {
    return {
      mode: 'payment',
      locale: 'fr',
      // Codes promo gérés dans Stripe (#139) : champ de saisie sur la page hébergée.
      allow_promotion_codes: true,
      // Carte uniquement, comme l'annoncent les CGV (#211). `payment_method_types`
      // est refusé depuis l'API 2026-09-30.endive ; Link n'est pas écarté par ce filtre.
      allowed_payment_method_types: ['card'],
      wallet_options: { link: { display: 'never' } },
      customer_email: input.customerEmail,
      client_reference_id: String(input.paymentId),
      metadata: { paymentId: String(input.paymentId), employeeId: String(input.employeeId) },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: input.currency,
            unit_amount: input.amountCents,
            product_data: { name: input.productName },
          },
        },
      ],
      invoice_creation: { enabled: true },
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    }
  }

  async createCheckoutSession(input: CreateCheckoutSessionInput): Promise<CheckoutSessionRef> {
    const session = await this.stripe().checkout.sessions.create(
      StripePaymentGateway.checkoutParams(input)
    )
    if (!session.url) {
      throw new Error('Stripe : session Checkout créée sans URL de paiement.')
    }
    return { id: session.id, url: session.url }
  }

  async retrieveCheckoutSession(sessionId: string): Promise<RetrievedCheckoutSession | null> {
    try {
      const session = await this.stripe().checkout.sessions.retrieve(sessionId)
      return StripePaymentGateway.sessionView(session)
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') return null
      throw error
    }
  }

  /**
   * L'API ne filtre pas sur `client_reference_id` : on parcourt les sessions
   * créées autour de la ligne locale. Au-delà de la limite, l'absence ne
   * prouverait rien : erreur plutôt que `null`.
   */
  async findCheckoutSessionId(input: FindCheckoutSessionInput): Promise<string | null> {
    const createdAt = Math.floor(input.createdAt.getTime() / 1000)
    const sessions = await this.stripe()
      .checkout.sessions.list({
        created: {
          gte: createdAt - SESSION_SEARCH_BEFORE_SECONDS,
          lte: createdAt + SESSION_SEARCH_AFTER_SECONDS,
        },
        limit: 100,
      })
      .autoPagingToArray({ limit: SESSION_SEARCH_LIMIT })
    const found = sessions.find(
      (session) => session.client_reference_id === String(input.paymentId)
    )
    if (found) return found.id
    if (sessions.length >= SESSION_SEARCH_LIMIT) {
      throw new Error('Stripe : trop de sessions pour conclure à une absence.')
    }
    return null
  }

  async expireCheckoutSession(sessionId: string): Promise<RetrievedCheckoutSession | null> {
    try {
      const session = await this.stripe().checkout.sessions.expire(sessionId)
      return StripePaymentGateway.sessionView(session)
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) throw error
      // Seule une session `open` expire : refus = payée ou expirée entre-temps, on relit.
      const session = await this.retrieveCheckoutSession(sessionId)
      if (session?.status === 'open') throw error
      return session
    }
  }

  /** Lecture pure d'une session Stripe, réduite à ce que le domaine utilise (#102, #139). */
  static sessionView(session: Stripe.Checkout.Session): RetrievedCheckoutSession {
    const amountTotal = session.amount_total ?? null
    const amountSubtotal = session.amount_subtotal ?? null
    return {
      id: session.id,
      paymentStatus: session.payment_status as RetrievedCheckoutSession['paymentStatus'],
      paymentIntentId: stripeIdOf(session.payment_intent),
      status: session.status as RetrievedCheckoutSession['status'],
      url: session.url ?? null,
      amountTotal,
      amountSubtotal,
      currency: session.currency ?? null,
      discountCents: checkoutDiscountCents({
        amountSubtotal,
        amountTotal,
        amountDiscount: session.total_details?.amount_discount ?? null,
      }),
      promotionCodeId: stripeIdOf(session.discounts?.[0]?.promotion_code),
    }
  }

  async retrievePromotionCode(promotionCodeId: string): Promise<RetrievedPromotionCode | null> {
    try {
      const promotion = await this.stripe().promotionCodes.retrieve(promotionCodeId)
      return { id: promotion.id, code: promotion.code }
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'resource_missing') return null
      throw error
    }
  }

  constructWebhookEvent(rawBody: string | Buffer, signature: string): PaymentGatewayWebhookEvent {
    if (!stripeConfig.webhookSecret) {
      throw new PaymentGatewayNotConfiguredError()
    }
    try {
      const event = this.webhooks().constructEvent(rawBody, signature, stripeConfig.webhookSecret)
      return {
        id: event.id,
        type: event.type,
        livemode: event.livemode,
        data: { object: event.data.object as unknown as Record<string, unknown> },
      }
    } catch (error) {
      if (error instanceof PaymentGatewayNotConfiguredError) throw error
      throw new InvalidStripeSignatureError()
    }
  }

  private stripe(): Stripe {
    if (!stripeConfig.secretKey) {
      throw new PaymentGatewayNotConfiguredError()
    }
    this.client ??= new Stripe(stripeConfig.secretKey)
    return this.client
  }

  /** L'utilitaire de signature ne fait aucun appel réseau et n'a pas besoin d'une clé valide. */
  private webhooks(): Stripe['webhooks'] {
    return (this.client ?? new Stripe(stripeConfig.secretKey ?? 'sk_test_signature_only')).webhooks
  }
}
