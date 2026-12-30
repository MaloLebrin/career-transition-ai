import { resolveFromAddress } from '#services/mail/from_address'
import { MailService } from '#services/mail/mail_service'
import env from '#start/env'
import { inject } from '@adonisjs/core'

export const DEFAULT_ALERT_FROM_EMAIL = 'noreply@jumpujob.fr'
export const DEFAULT_ALERT_FROM_NAME = 'jumpUjob'

/** Lues à l'envoi (et non au chargement du module) pour suivre `env`. */
function resolveAddresses() {
  // Expéditeur partagé (#177) ; le nom par défaut sert aussi de nom au destinataire.
  const from = resolveFromAddress({
    email: DEFAULT_ALERT_FROM_EMAIL,
    name: DEFAULT_ALERT_FROM_NAME,
  })
  return {
    fromEmail: from.email,
    fromName: from.name ?? DEFAULT_ALERT_FROM_NAME,
    payment: env.get('PAYMENT_ALERT_EMAIL')?.trim() || null,
    expertRequest: env.get('EXPERT_REQUEST_ALERT_EMAIL')?.trim() || null,
  }
}

export interface PaymentAlertInput {
  paymentId: number
  employeeId: number
  /** Montant réellement encaissé, en centimes. */
  amountCents: number
  discountCents: number
  currency: string
  promoCode: string | null
}

export interface ExpertRequestAlertInput {
  expertRequestId: number
  employeeId: number
  availability: string | null
}

/**
 * Alertes e-mail adressées à l'équipe (hors notifications in-app) : un
 * paiement de forfait encaissé (ou encaissé en double, #211), une demande d'accompagnement par un expert.
 * Chaque alerte part vers sa propre adresse (`PAYMENT_ALERT_EMAIL`,
 * `EXPERT_REQUEST_ALERT_EMAIL`) ; adresse absente → aucun envoi.
 *
 * Aucun nom ni e-mail de candidat : id seulement, comme les notifications de
 * l'équipe (les e-mails survivent à `candidate:purge`, docs/RGPD.md).
 */
@inject()
export class TeamAlertMailService {
  constructor(private mail: MailService) {}

  /** `true` si un e-mail a été envoyé. */
  async paymentReceived(input: PaymentAlertInput): Promise<boolean> {
    const { fromEmail, fromName, payment } = resolveAddresses()
    if (!payment) return false

    const lines = ['Un particulier vient de régler son forfait.', '', ...paymentLines(input)]

    await this.mail.send({
      from: { email: fromEmail, name: fromName },
      to: { email: payment, name: fromName },
      subject: `Nouveau paiement — candidat #${input.employeeId}`,
      text: lines.join('\n'),
      tags: ['team-alert', 'payment_received'],
      metadata: { kind: 'payment_received', paymentId: input.paymentId },
    })
    return true
  }

  /**
   * Paiement encaissé alors qu'un autre ouvre déjà l'accès (#211) : à
   * rembourser dans Stripe. `true` si un e-mail a été envoyé.
   */
  async duplicatePayment(input: PaymentAlertInput): Promise<boolean> {
    const { fromEmail, fromName, payment } = resolveAddresses()
    if (!payment) return false

    const lines = [
      'Un particulier a payé son forfait deux fois : ce paiement est à rembourser dans Stripe.',
      '',
      ...paymentLines(input),
      '',
      'Son accès reste ouvert par l’autre paiement. Aucun remboursement n’est lancé automatiquement.',
    ]

    await this.mail.send({
      from: { email: fromEmail, name: fromName },
      to: { email: payment, name: fromName },
      subject: `Doublon à rembourser — candidat #${input.employeeId}`,
      text: lines.join('\n'),
      tags: ['team-alert', 'payment_duplicate'],
      metadata: { kind: 'payment_duplicate', paymentId: input.paymentId },
    })
    return true
  }

  /** `true` si un e-mail a été envoyé. */
  async expertRequested(input: ExpertRequestAlertInput): Promise<boolean> {
    const { fromEmail, fromName, expertRequest } = resolveAddresses()
    if (!expertRequest) return false

    const lines = [
      'Un particulier demande à être accompagné par un expert.',
      '',
      `Candidat : #${input.employeeId}`,
      `Demande : #${input.expertRequestId}`,
    ]
    if (input.availability) lines.push(`Disponibilités : ${input.availability}`)
    lines.push('', 'À assigner depuis le back-office (demandes d’accompagnement).')

    await this.mail.send({
      from: { email: fromEmail, name: fromName },
      to: { email: expertRequest, name: fromName },
      subject: `Demande d’accompagnement — candidat #${input.employeeId}`,
      text: lines.join('\n'),
      tags: ['team-alert', 'expert_request_created'],
      metadata: { kind: 'expert_request_created', expertRequestId: input.expertRequestId },
    })
    return true
  }
}

function paymentLines(input: PaymentAlertInput): string[] {
  return [
    `Candidat : #${input.employeeId}`,
    `Paiement : #${input.paymentId}`,
    `Montant encaissé : ${formatAmount(input.amountCents, input.currency)}`,
    ...(input.discountCents > 0
      ? [`Remise : ${formatAmount(input.discountCents, input.currency)}`]
      : []),
    ...(input.promoCode ? [`Code promo : ${input.promoCode}`] : []),
  ]
}

function formatAmount(cents: number, currency: string): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100)
}
