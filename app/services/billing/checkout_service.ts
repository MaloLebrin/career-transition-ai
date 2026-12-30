import billingConfig from '#config/billing'
import {
  CheckoutProcessingError,
  CheckoutSessionNotFoundError,
  CheckoutStartingError,
  EmailNotVerifiedError,
  EntitlementAlreadyGrantedError,
  PaymentsDisabledError,
} from '#exceptions/billing_errors'
import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import CandidatePayment from '#models/candidate_payment'
import Employee from '#models/employee'
import type User from '#models/user'
import { reportError } from '#services/error_tracking_service'
import { PaymentsService } from '#services/billing/payments_service'
import { PromotionCodesService } from '#services/billing/promotion_codes_service'
import { StripePaymentGateway } from '#services/billing/stripe_payment_gateway'
import { EntitlementsService } from '#services/entitlements_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import {
  BILLING_PATHS,
  CHECKOUT_RETURN_STATES,
  type CheckoutReturnState,
  PAYMENT_PRODUCTS,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  type PaymentStatus,
  RESULTS_PRODUCT_NAME,
} from '#shared/constants/billing'
import { TERMS_VERSION } from '#shared/constants/legal'
import { returnStateOf } from '#shared/helpers/billing/checkout_return'
import { isCheckoutSettled } from '#shared/helpers/billing/checkout_session'
import type {
  CheckoutReconcileResult,
  CheckoutStartResult,
  OfferView,
  PaymentSettlement,
  RetrievedCheckoutSession,
} from '#shared/types/billing/checkout'
import { appUrl } from '#utils/app_url'
import { forNoKeyUpdate } from '#utils/row_lock'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { setTimeout as wait } from 'node:timers/promises'

/** Âge au-delà duquel un `pending` sans session n'est plus un départ en cours. */
const STARTING_WINDOW_SECONDS = 120

const CONCURRENT_START_POLL_MS = 100

/** Issue d'une session qui n'est plus ouverte (`closeSession`). */
type SessionState = 'settled' | 'processing' | 'abandoned' | 'inconsistent'

/** Lignes locales qu'un règlement confirmé par Stripe peut encore faire passer à `paid`. */
const UNSETTLED_STATUSES: PaymentStatus[] = [
  PAYMENT_STATUSES.PENDING,
  PAYMENT_STATUSES.CANCELED,
  PAYMENT_STATUSES.FAILED,
]

/** Le candidat a déjà validé un paiement : ne plus en proposer d'autre. */
const isEngaged = (state: SessionState) => state !== 'abandoned'

/**
 * Achat du forfait par un particulier (#102).
 *
 * `start` : contrôles (paiement activé, compte B2C, e-mail vérifié, pas déjà
 * payé), paiement `pending`, session Stripe Checkout, redirection externe.
 * `reconcile` : au retour sur la page de succès, relit la session chez Stripe
 * et débloque si elle est payée — le candidat n'attend pas le webhook (#104),
 * qui reste la source de vérité en cas de fermeture d'onglet.
 * `syncPending` : même recoupement pour un paiement resté `pending` (#212).
 *
 * Codes promo (#139) : saisis sur la page Stripe, jamais ici. La session relue
 * porte la remise (`amount_total` < `amount_subtotal`) et l'id du code ; un code
 * à 100 % donne `no_payment_required`, réglé sans PaymentIntent.
 */
@inject()
export class CheckoutService {
  /** Attente maximale d'un départ simultané ; réduite en test. */
  concurrentStartTimeoutMs = 10_000

  constructor(
    private gateway: StripePaymentGateway,
    private entitlements: EntitlementsService,
    private payments: PaymentsService,
    private promotionCodes: PromotionCodesService
  ) {}

  public async offerFor(user: User): Promise<OfferView> {
    const employee = await this.candidateFor(user)
    return {
      hasPaidAccess: await this.entitlements.hasResultsAccess(employee.id),
      emailVerified: Boolean(user.emailVerifiedAt),
      paymentsEnabled: billingConfig.paymentsEnabled,
      priceCents: billingConfig.resultsPriceCents,
      currency: billingConfig.currency,
      termsVersion: TERMS_VERSION,
    }
  }

  public async start(user: User): Promise<CheckoutStartResult> {
    if (!billingConfig.paymentsEnabled) throw new PaymentsDisabledError()
    const employee = await this.candidateFor(user)
    if (!user.emailVerifiedAt) throw new EmailNotVerifiedError()
    if (await this.entitlements.hasResultsAccess(employee.id)) {
      throw new EntitlementAlreadyGrantedError()
    }

    const deadline = Date.now() + this.concurrentStartTimeoutMs
    let reused = await this.reusePendingSession(employee)
    let payment = reused ? null : await this.createPending(user, employee)
    while (!reused && !payment) {
      // Double clic : l'autre requête ouvre la session, on attend de rendre la même.
      if (Date.now() >= deadline) throw new CheckoutStartingError()
      await wait(CONCURRENT_START_POLL_MS)
      reused = await this.reusePendingSession(employee)
      payment = reused ? null : await this.createPending(user, employee)
    }
    if (reused) return reused
    return this.openSession(user, employee, payment!)
  }

  private async openSession(
    user: User,
    employee: Employee,
    payment: CandidatePayment
  ): Promise<CheckoutStartResult> {
    try {
      const session = await this.gateway.createCheckoutSession({
        paymentId: payment.id,
        employeeId: employee.id,
        amountCents: payment.amountCents,
        currency: payment.currency,
        productName: RESULTS_PRODUCT_NAME,
        customerEmail: user.email,
        successUrl: appUrl(`${BILLING_PATHS.success}?session_id={CHECKOUT_SESSION_ID}`),
        cancelUrl: appUrl(BILLING_PATHS.cancel),
      })
      payment.stripeCheckoutSessionId = session.id
      await payment.save()
      return { paymentId: payment.id, url: session.url }
    } catch (error) {
      // Pas de `pending` orphelin si Stripe a échoué.
      await this.payments.markFailed(payment)
      throw error
    }
  }

  public async reconcile(user: User, sessionId: string): Promise<CheckoutReconcileResult> {
    const employee = await this.candidateFor(user)
    const payment = await CandidatePayment.query()
      .where('stripeCheckoutSessionId', sessionId)
      .where('employeeId', employee.id)
      .first()
    if (!payment) throw new CheckoutSessionNotFoundError()
    return { paymentId: payment.id, state: await this.returnStateFor(payment, sessionId) }
  }

  /**
   * État annoncé au retour (#212). Payé, remboursé ou retiré : la ligne locale
   * fait foi. Sinon Stripe est relu, même sur une ligne annulée ou en échec :
   * proposer de réessayer alors que l'argent est encaissé ferait payer deux fois.
   */
  private async returnStateFor(
    payment: CandidatePayment,
    sessionId: string
  ): Promise<CheckoutReturnState> {
    const local = () =>
      returnStateOf({
        status: payment.status,
        isRevoked: payment.revokedAt !== null,
        revokeReason: payment.revokeReason,
      })
    if (!UNSETTLED_STATUSES.includes(payment.status)) return local()

    let session: RetrievedCheckoutSession | null
    try {
      session = await this.gateway.retrieveCheckoutSession(sessionId)
    } catch (error) {
      // Stripe injoignable : rien n'est conclu, la page réessaie d'elle-même.
      reportError(error, {
        tags: { feature: 'stripe_payment', step: 'reconcile' },
        extra: { paymentId: payment.id },
      })
      return CHECKOUT_RETURN_STATES.PROCESSING
    }

    const isPending = payment.status === PAYMENT_STATUSES.PENDING
    if (!session && isPending) throw new CheckoutSessionNotFoundError()
    if (session?.status === 'open') {
      return isPending ? CHECKOUT_RETURN_STATES.INCOMPLETE : local()
    }
    const outcome = await this.closeSession(payment, session)
    if (outcome === 'inconsistent') return CHECKOUT_RETURN_STATES.INCONSISTENT
    await payment.refresh()
    // Annulée localement mais validée chez Stripe : le règlement est encore attendu.
    if (outcome === 'processing' && payment.status === PAYMENT_STATUSES.CANCELED) {
      return CHECKOUT_RETURN_STATES.PROCESSING
    }
    return local()
  }

  /**
   * Recoupe avec Stripe un paiement resté `pending` (#212, `StalePaymentsService`).
   * Une session encore ouverte, en attente de règlement ou incohérente ne change
   * rien ; une panne de Stripe remonte sans aucune écriture de statut. De même
   * pour une session enregistrée que Stripe ne connaît pas : l'absence trahit
   * plutôt une clé d'un autre compte, elle ne prouve pas que rien n'est encaissé.
   */
  public async syncPending(payment: CandidatePayment): Promise<SessionState> {
    const sessionId = payment.stripeCheckoutSessionId ?? (await this.recoverSessionId(payment))
    const session = sessionId ? await this.gateway.retrieveCheckoutSession(sessionId) : null
    if (sessionId && !session) throw new CheckoutSessionNotFoundError()
    if (session?.status === 'open') return 'processing'
    return this.closeSession(payment, session)
  }

  /** Session créée chez Stripe mais dont l'id n'a pas été enregistré (arrêt entre les deux). */
  private async recoverSessionId(payment: CandidatePayment): Promise<string | null> {
    const sessionId = await this.gateway.findCheckoutSessionId({
      paymentId: payment.id,
      createdAt: payment.createdAt.toJSDate(),
    })
    if (sessionId) {
      await CandidatePayment.query()
        .where('id', payment.id)
        .whereNull('stripeCheckoutSessionId')
        .update({ stripeCheckoutSessionId: sessionId })
      await payment.refresh()
    }
    return sessionId
  }

  /**
   * Fait le point sur les sessions déjà créées (#211). Une session `open` est
   * réutilisée (même URL) plutôt que doublée à chaque clic. Une session
   * `complete` n'est jamais annulée et n'en laisse jamais créer une autre :
   * réglée, elle est enregistrée ; en attente de règlement (ou incohérente,
   * signalée par `sessionMatches`), le départ est refusé.
   */
  private async reusePendingSession(employee: Employee): Promise<CheckoutStartResult | null> {
    const pending = await CandidatePayment.query()
      .where('employeeId', employee.id)
      .where('provider', PAYMENT_PROVIDERS.STRIPE)
      .where('status', PAYMENT_STATUSES.PENDING)
      .whereNotNull('stripeCheckoutSessionId')
      .orderBy('id', 'desc')

    const states: SessionState[] = []
    const open: { payment: CandidatePayment; url: string | null }[] = []
    for (const payment of pending) {
      const session = await this.gateway.retrieveCheckoutSession(payment.stripeCheckoutSessionId!)
      if (session?.status === 'open') open.push({ payment, url: session.url })
      else states.push(await this.closeSession(payment, session))
    }

    // Une seule page de paiement reste ouverte, et aucune si un paiement est déjà engagé.
    const reusable = states.some(isEngaged) ? undefined : open.find(({ url }) => url)
    for (const { payment } of open.filter((candidate) => candidate !== reusable)) {
      const session = await this.gateway.expireCheckoutSession(payment.stripeCheckoutSessionId!)
      states.push(await this.closeSession(payment, session))
    }

    if (states.some(isEngaged)) {
      // Payée pendant qu'on expirait l'autre : la page gardée ne doit plus encaisser.
      if (reusable) {
        const { payment } = reusable
        const session = await this.gateway.expireCheckoutSession(payment.stripeCheckoutSessionId!)
        states.push(await this.closeSession(payment, session))
      }
      if (states.includes('settled')) throw new EntitlementAlreadyGrantedError()
      throw new CheckoutProcessingError()
    }
    return reusable?.url ? { paymentId: reusable.payment.id, url: reusable.url } : null
  }

  /**
   * Répercute l'état d'une session qui n'est plus ouverte : réglée → `paid` ;
   * expirée ou disparue → `canceled` ; tout autre état → laissée telle quelle.
   */
  private async closeSession(
    payment: CandidatePayment,
    session: RetrievedCheckoutSession | null
  ): Promise<SessionState> {
    if (session && isCheckoutSettled(session.paymentStatus)) {
      if (!this.sessionMatches(payment, session)) return 'inconsistent'
      await this.payments.markPaid(payment, await this.settlementFor(session))
      return 'settled'
    }
    if (session && session.status !== 'expired') return 'processing'
    await this.payments.markCanceled(payment)
    return 'abandoned'
  }

  /**
   * Crée le paiement `pending`, ou rend `null` si un autre départ du même
   * candidat est en cours (double clic, #211). La fiche n'est verrouillée que
   * le temps de cette écriture, jamais pendant un appel à Stripe.
   */
  private async createPending(user: User, employee: Employee): Promise<CandidatePayment | null> {
    return db.transaction(async (trx) => {
      await forNoKeyUpdate(Employee.query({ client: trx }).where('userId', user.id))

      const payments = await CandidatePayment.query({ client: trx })
        .where('employeeId', employee.id)
        .whereIn('status', [PAYMENT_STATUSES.PAID, PAYMENT_STATUSES.PENDING])
      if (payments.some((payment) => payment.grantsAccess)) {
        throw new EntitlementAlreadyGrantedError()
      }
      // Un `pending` sans session plus ancien est un reliquat, pas un départ en cours.
      const startingSince = DateTime.now().minus({ seconds: STARTING_WINDOW_SECONDS })
      const concurrent = payments.some(
        (payment) =>
          payment.status === PAYMENT_STATUSES.PENDING &&
          (payment.stripeCheckoutSessionId !== null || payment.createdAt > startingSince)
      )
      if (concurrent) return null

      return CandidatePayment.create(
        {
          employeeId: employee.id,
          userId: user.id,
          organizationId: employee.organizationId,
          productCode: PAYMENT_PRODUCTS.RESULTS_ACCESS,
          provider: PAYMENT_PROVIDERS.STRIPE,
          status: PAYMENT_STATUSES.PENDING,
          amountCents: billingConfig.resultsPriceCents,
          currency: billingConfig.currency,
          stripeCheckoutSessionId: null,
          stripePaymentIntentId: null,
          // Renonciation expresse au droit de rétractation, cochée dans le formulaire.
          withdrawalWaivedAt: DateTime.now(),
        },
        { client: trx }
      )
    })
  }

  /** Recoupement session, prix catalogue, devise et cohérence d'un règlement à 0 € (#139). */
  private sessionMatches(payment: CandidatePayment, session: RetrievedCheckoutSession): boolean {
    return this.payments.sessionMatches(payment, {
      sessionId: session.id,
      amountTotal: session.amountTotal,
      amountSubtotal: session.amountSubtotal,
      currency: session.currency,
      paymentStatus: session.paymentStatus,
      discountCents: session.discountCents,
    })
  }

  /** Ce que Stripe a réglé (montant, remise, code promo et son libellé relu au mieux, #139). */
  private async settlementFor(session: RetrievedCheckoutSession): Promise<PaymentSettlement> {
    return {
      paymentIntentId: session.paymentIntentId,
      amountTotalCents: session.amountTotal,
      discountCents: session.discountCents,
      promotionCodeId: session.promotionCodeId,
      promoCode: await this.promotionCodes.labelFor(session.promotionCodeId),
    }
  }

  /** Fiche du particulier connecté ; les candidats B2B n'ont rien à acheter. */
  private async candidateFor(user: User): Promise<Employee> {
    const employee = await Employee.query()
      .where('userId', user.id)
      .where('organizationId', user.organizationId)
      .first()
    if (!employee) throw new CandidateProfileNotFoundError()
    if (employee.accountType !== ACCOUNT_TYPES.B2C) {
      throw new CandidateProfileNotFoundError('Le forfait est réservé aux particuliers.')
    }
    return employee
  }
}
