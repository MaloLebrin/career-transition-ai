/**
 * Facturation du forfait particuliers (épic B2C #90, domaine « droits d'accès » #94).
 * Les valeurs alimentent les contraintes CHECK de `candidate_payments`.
 */

/** Produit acheté. Un seul aujourd'hui : l'accès complet aux résultats. */
export const PAYMENT_PRODUCTS = {
  RESULTS_ACCESS: 'results_access',
} as const

export type PaymentProduct = (typeof PAYMENT_PRODUCTS)[keyof typeof PAYMENT_PRODUCTS]

export const paymentProductValues = Object.values(PAYMENT_PRODUCTS)

/** Origine du paiement : Stripe Checkout (#102) ou octroi manuel par un super admin (#107). */
export const PAYMENT_PROVIDERS = {
  STRIPE: 'stripe',
  MANUAL: 'manual',
} as const

export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[keyof typeof PAYMENT_PROVIDERS]

export const paymentProviderValues = Object.values(PAYMENT_PROVIDERS)

/**
 * Cycle de vie d'un paiement. Seul `paid` (sans `revoked_at`) ouvre les
 * droits ; `refunded` les retire, `revoked_at` aussi sans changer le statut.
 */
export const PAYMENT_STATUSES = {
  PENDING: 'pending',
  PAID: 'paid',
  FAILED: 'failed',
  CANCELED: 'canceled',
  REFUNDED: 'refunded',
} as const

export type PaymentStatus = (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES]

export const paymentStatusValues = Object.values(PAYMENT_STATUSES)

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  [PAYMENT_STATUSES.PENDING]: 'En attente',
  [PAYMENT_STATUSES.PAID]: 'Payé',
  [PAYMENT_STATUSES.FAILED]: 'Échoué',
  [PAYMENT_STATUSES.CANCELED]: 'Annulé',
  [PAYMENT_STATUSES.REFUNDED]: 'Remboursé',
}

/**
 * `payment_status` d'une session Stripe Checkout. `no_payment_required` : total
 * ramené à 0 par un code promo à 100 % (#139) — la session est réglée sans
 * PaymentIntent. Voir `isCheckoutSettled` (`#shared/helpers/billing/checkout_session`).
 */
export const CHECKOUT_PAYMENT_STATUSES = {
  PAID: 'paid',
  UNPAID: 'unpaid',
  NO_PAYMENT_REQUIRED: 'no_payment_required',
} as const

export type CheckoutPaymentStatus =
  (typeof CHECKOUT_PAYMENT_STATUSES)[keyof typeof CHECKOUT_PAYMENT_STATUSES]

export const checkoutPaymentStatusValues = Object.values(CHECKOUT_PAYMENT_STATUSES)

/** Longueur maximale du libellé d'un code promo conservé (`candidate_payments.promo_code`, #139). */
export const PROMO_CODE_MAX = 100

/**
 * Ce que la page de retour de Stripe annonce au candidat (#212). Seul
 * `processing` se résout sans lui ; tout autre état a une sortie (réessayer ou écrire).
 */
export const CHECKOUT_RETURN_STATES = {
  /** Réglé, accès ouvert. */
  PAID: 'paid',
  /** Validé chez Stripe, règlement attendu — ou Stripe injoignable. */
  PROCESSING: 'processing',
  /** Page de paiement encore ouverte : rien n'a été validé. */
  INCOMPLETE: 'incomplete',
  FAILED: 'failed',
  CANCELED: 'canceled',
  REFUNDED: 'refunded',
  /** Encaissé alors que l'accès était déjà ouvert : à rembourser. */
  DUPLICATE: 'duplicate',
  /** Accès retiré par l'équipe, sans remboursement enregistré. */
  REVOKED: 'revoked',
  /** Réglé chez Stripe, mais le montant ou la devise ne correspond pas. */
  INCONSISTENT: 'inconsistent',
} as const

export type CheckoutReturnState =
  (typeof CHECKOUT_RETURN_STATES)[keyof typeof CHECKOUT_RETURN_STATES]

export const checkoutReturnStateValues = Object.values(CHECKOUT_RETURN_STATES)

/** Balayage des paiements sans issue (#212, `StalePaymentsService`). */
export const PAYMENT_SWEEP = {
  /** Âge à partir duquel un `pending` est recoupé avec Stripe. */
  PENDING_MINUTES: 60,
  /** Âge à partir duquel un droit ouvert sans effets exécutés est repris. */
  EFFECTS_MINUTES: 15,
  /** Délai minimal entre deux passages sur la même ligne, inférieur à la fréquence du job. */
  RECHECK_MINUTES: 30,
  /** Lignes traitées au plus par passage et par balayage. */
  BATCH_SIZE: 50,
  /** Échecs de suite au-delà desquels Stripe est jugé injoignable : le passage s'arrête. */
  MAX_CONSECUTIVE_ERRORS: 3,
} as const

/** Devise unique du forfait (code ISO 4217 en minuscules, comme Stripe). */
export const BILLING_CURRENCY = 'eur'

/** Prix TTC par défaut du forfait, en centimes (à confirmer par le PO — question 1 de #90). */
export const DEFAULT_RESULTS_PRICE_CENTS = 4900

/** Libellé de la ligne Stripe Checkout (facture et page de paiement). */
export const RESULTS_PRODUCT_NAME = 'Forfait jumpUjob — accès complet aux résultats'

/** Routes du parcours de paiement (#102), côté candidat. */
export const BILLING_PATHS = {
  home: '/dashboard/candidat',
  synthesis: '/dashboard/candidat/synthesis',
  offer: '/dashboard/candidat/offre',
  checkout: '/dashboard/candidat/offre/checkout',
  success: '/dashboard/candidat/billing/success',
  cancel: '/dashboard/candidat/billing/cancel',
} as const

/** Chemin public du webhook Stripe (#104) : hors `guest`/`auth`, exempté de CSRF, signé. */
export const STRIPE_WEBHOOK_PATH = '/webhooks/stripe'

/**
 * Événements Stripe traités par `StripeWebhooksService` (#104) ; ce sont aussi
 * ceux à abonner dans le tableau de bord Stripe (docs/STRIPE.md). Tout autre
 * type est accusé réception et ignoré.
 */
export const STRIPE_WEBHOOK_EVENTS = {
  CHECKOUT_COMPLETED: 'checkout.session.completed',
  ASYNC_PAYMENT_SUCCEEDED: 'checkout.session.async_payment_succeeded',
  ASYNC_PAYMENT_FAILED: 'checkout.session.async_payment_failed',
  CHECKOUT_EXPIRED: 'checkout.session.expired',
  CHARGE_REFUNDED: 'charge.refunded',
} as const

export type StripeWebhookEvent = (typeof STRIPE_WEBHOOK_EVENTS)[keyof typeof STRIPE_WEBHOOK_EVENTS]

export const stripeWebhookEventValues = Object.values(STRIPE_WEBHOOK_EVENTS)

/** Issue du traitement d'un événement webhook (#104). */
export const WEBHOOK_OUTCOMES = {
  /** Événement traité et journalisé. */
  PROCESSED: 'processed',
  /** Déjà traité (rejeu Stripe) : aucun effet. */
  DUPLICATE: 'duplicate',
  /** Type non suivi : accusé réception seulement. */
  IGNORED: 'ignored',
  /** Type suivi mais aucun paiement local correspondant. */
  UNMATCHED: 'unmatched',
} as const

export type WebhookOutcome = (typeof WEBHOOK_OUTCOMES)[keyof typeof WEBHOOK_OUTCOMES]

/** Motif posé sur `candidate_payments.revoke_reason` lors d'un remboursement Stripe. */
export const STRIPE_REFUND_REVOKE_REASON = 'Remboursement Stripe'

/**
 * Motif posé sur un paiement Stripe encaissé alors que le candidat avait déjà
 * un droit actif : la ligne reste `paid` (l'argent est reçu) mais révoquée,
 * à rembourser manuellement dans Stripe (docs/STRIPE.md).
 */
export const DUPLICATE_PAYMENT_REVOKE_REASON = 'Doublon : paiement à rembourser dans Stripe'

/** Back-office super admin des particuliers et des paiements (#107). */
export const BILLING_ADMIN_PATHS = {
  b2c: '/dashboard/super-admin/b2c',
  payments: '/dashboard/super-admin/payments',
  grant: (employeeId: number) => `/dashboard/super-admin/b2c/${employeeId}/entitlement/grant`,
  /** Expert d'un particulier (#236) : `PUT` le remplace, `DELETE` le retire. */
  expert: (employeeId: number) => `/dashboard/super-admin/b2c/${employeeId}/expert`,
  revoke: (paymentId: number) => `/dashboard/super-admin/payments/${paymentId}/revoke`,
} as const

/** Taille de page des listes du back-office B2C (paiements, particuliers ; #107). */
export const ADMIN_LIST_PAGE_SIZE = 50

/** Taille de page de la liste des paiements du back-office (#107). */
export const PAYMENTS_PAGE_SIZE = ADMIN_LIST_PAGE_SIZE

/** Longueur maximale du motif de révocation d'un accès (#107). */
export const REVOKE_REASON_MAX = 500
