import type {
  CheckoutSessionRef,
  CreateCheckoutSessionInput,
  FindCheckoutSessionInput,
  PaymentGatewayWebhookEvent,
  RetrievedCheckoutSession,
  RetrievedPromotionCode,
} from '#shared/types/billing/checkout'

/**
 * Passerelle de paiement (#102). Une seule implémentation réelle
 * (`StripePaymentGateway`) ; les tests la remplacent par
 * `FakeStripeGateway` (`#tests/support/fake_stripe`), sans réseau.
 */
export interface PaymentGateway {
  createCheckoutSession(input: CreateCheckoutSessionInput): Promise<CheckoutSessionRef>
  /** `null` si la session n'existe pas chez le prestataire. */
  retrieveCheckoutSession(sessionId: string): Promise<RetrievedCheckoutSession | null>
  /**
   * Id de la session créée pour un paiement dont l'id Stripe n'a pas été
   * enregistré (#212) ; `null` si aucune n'existe. Lève une erreur si la
   * recherche n'a pas pu être complète : l'absence doit être certaine.
   */
  findCheckoutSessionId(input: FindCheckoutSessionInput): Promise<string | null>
  /**
   * Expire une session abandonnée (#211) : elle ne peut plus encaisser. Rend
   * l'état réel de la session — `expired`, ou `complete` si le candidat l'a
   * terminée entre-temps — et `null` si elle n'existe pas.
   */
  expireCheckoutSession(sessionId: string): Promise<RetrievedCheckoutSession | null>
  /** Libellé d'un code promotionnel (#139) ; `null` s'il n'existe pas chez le prestataire. */
  retrievePromotionCode(promotionCodeId: string): Promise<RetrievedPromotionCode | null>
  /** Vérifie la signature et désérialise l'événement ; `InvalidStripeSignatureError` sinon. */
  constructWebhookEvent(rawBody: string | Buffer, signature: string): PaymentGatewayWebhookEvent
}
