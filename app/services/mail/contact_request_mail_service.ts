import { resolveFromAddress } from '#services/mail/from_address'
import { MailService } from '#services/mail/mail_service'
import { CONTACT_REQUEST_TYPES, type ContactFormType } from '#shared/constants/contact_request'
import { PRIVACY_CONTACT_EMAIL } from '#shared/constants/legal'
import env from '#start/env'
import { inject } from '@adonisjs/core'

export const DEFAULT_ADMIN_CONTACT_EMAIL = 'contact@jumpujob.fr'
export const DEFAULT_CONTACT_FROM_NAME = 'jumpUjob'

/** Lu à l'envoi (et non au chargement du module) pour suivre `env`. */
function resolveAddresses() {
  // Expéditeur partagé (#177) ; le nom par défaut sert aussi de nom au destinataire.
  const from = resolveFromAddress()
  return {
    admin: env.get('ADMIN_CONTACT_EMAIL') || DEFAULT_ADMIN_CONTACT_EMAIL,
    fromEmail: from.email,
    fromName: from.name ?? DEFAULT_CONTACT_FROM_NAME,
  }
}

interface ContactRequestData {
  name: string
  email: string
  phone?: string | null
  organization?: string | null
  message: string
  type: ContactFormType
}

@inject()
export class ContactRequestMailService {
  constructor(private mailService: MailService) {}

  async sendAdminNotification(data: ContactRequestData): Promise<void> {
    const typeLabel = data.type === 'demo' ? 'Demande de démo' : 'Prise de contact'
    const { admin, fromEmail, fromName } = resolveAddresses()

    await this.mailService.send({
      from: { email: fromEmail, name: fromName },
      to: { email: admin, name: fromName },
      subject: `[${typeLabel}] ${data.name} — ${data.organization ?? data.email}`,
      html: buildAdminHtml(data, typeLabel),
      text: buildAdminText(data, typeLabel),
      tags: ['contact-request', data.type],
    })
  }

  async sendConfirmationToRequester(data: ContactRequestData): Promise<void> {
    const typeLabel = data.type === 'demo' ? 'demande de démo' : 'message'
    const { fromEmail, fromName } = resolveAddresses()

    await this.mailService.send({
      from: { email: fromEmail, name: fromName },
      to: { email: data.email, name: data.name },
      subject: `Votre ${typeLabel} a bien été reçu — jumpUjob`,
      html: buildConfirmationHtml(data, typeLabel),
      text: buildConfirmationText(data, typeLabel),
      tags: ['contact-confirmation', data.type],
    })
  }

  /** Liste d'attente (#227) : l'équipe reçoit l'adresse, seule donnée demandée. */
  async sendWaitlistNotification(email: string): Promise<void> {
    const { admin, fromEmail, fromName } = resolveAddresses()
    const intro = 'Une adresse à prévenir de l’ouverture des inscriptions aux particuliers :'

    await this.mailService.send({
      from: { email: fromEmail, name: fromName },
      to: { email: admin, name: fromName },
      subject: `[Liste d’attente] ${email}`,
      html: buildWaitlistHtml('Liste d’attente', [intro, email]),
      text: ['Liste d’attente', '', intro, email].join('\n'),
      tags: ['contact-request', CONTACT_REQUEST_TYPES.WAITLIST],
    })
  }

  /** Confirmation à l'inscrit : à quoi sert son adresse et comment la faire retirer. */
  async sendWaitlistConfirmation(email: string): Promise<void> {
    const { fromEmail, fromName } = resolveAddresses()
    const paragraphs = [
      'Votre adresse est bien enregistrée. Nous vous écrirons dès que les particuliers pourront créer leur compte.',
      `Elle ne sert qu’à cela. Pour la faire retirer, ou si vous n’êtes pas à l’origine de cette demande, écrivez à ${PRIVACY_CONTACT_EMAIL}.`,
    ]

    await this.mailService.send({
      from: { email: fromEmail, name: fromName },
      to: { email },
      subject: 'Vous êtes sur la liste d’attente — jumpUjob',
      html: buildWaitlistHtml('Bonjour,', [...paragraphs, 'À bientôt,', 'L’équipe jumpUjob']),
      text: ['Bonjour,', '', ...paragraphs, '', 'À bientôt,', 'L’équipe jumpUjob'].join('\n'),
      tags: ['contact-confirmation', CONTACT_REQUEST_TYPES.WAITLIST],
    })
  }
}

function buildWaitlistHtml(title: string, paragraphs: string[]): string {
  return `
<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8" /></head>
<body style="font-family: sans-serif; color: #1e2f3f; max-width: 600px; margin: 0 auto; padding: 24px;">
  <h2 style="color: #1e2f3f;">${escapeHtml(title)}</h2>
  ${paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('\n  ')}
</body>
</html>
`
}

function buildAdminHtml(data: ContactRequestData, typeLabel: string): string {
  return `
<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8" /></head>
<body style="font-family: sans-serif; color: #1e2f3f; max-width: 600px; margin: 0 auto; padding: 24px;">
  <h2 style="color: #1e2f3f;">${typeLabel}</h2>
  <table style="width: 100%; border-collapse: collapse;">
    <tr><td style="padding: 8px 0; font-weight: bold; width: 160px;">Nom</td><td>${escapeHtml(data.name)}</td></tr>
    <tr><td style="padding: 8px 0; font-weight: bold;">Email</td><td><a href="mailto:${escapeHtml(data.email)}">${escapeHtml(data.email)}</a></td></tr>
    ${data.phone ? `<tr><td style="padding: 8px 0; font-weight: bold;">Téléphone</td><td>${escapeHtml(data.phone)}</td></tr>` : ''}
    ${data.organization ? `<tr><td style="padding: 8px 0; font-weight: bold;">Organisation</td><td>${escapeHtml(data.organization)}</td></tr>` : ''}
    <tr><td style="padding: 8px 0; font-weight: bold;">Type</td><td>${typeLabel}</td></tr>
  </table>
  <hr style="margin: 16px 0; border: none; border-top: 1px solid #e5e7eb;" />
  <h3 style="color: #1e2f3f;">Message</h3>
  <p style="white-space: pre-wrap; background: #f9fafb; padding: 16px; border-radius: 8px;">${escapeHtml(data.message)}</p>
</body>
</html>
`
}

function buildAdminText(data: ContactRequestData, typeLabel: string): string {
  return [
    typeLabel,
    '',
    `Nom : ${data.name}`,
    `Email : ${data.email}`,
    data.phone ? `Téléphone : ${data.phone}` : null,
    data.organization ? `Organisation : ${data.organization}` : null,
    '',
    'Message :',
    data.message,
  ]
    .filter((line) => line !== null)
    .join('\n')
}

function buildConfirmationHtml(data: ContactRequestData, typeLabel: string): string {
  return `
<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8" /></head>
<body style="font-family: sans-serif; color: #1e2f3f; max-width: 600px; margin: 0 auto; padding: 24px;">
  <h2 style="color: #1e2f3f;">Bonjour ${escapeHtml(data.name)},</h2>
  <p>Nous avons bien reçu votre ${typeLabel} et reviendrons vers vous sous <strong>48h ouvrées</strong>.</p>
  <hr style="margin: 16px 0; border: none; border-top: 1px solid #e5e7eb;" />
  <p style="color: #6b7280; font-size: 14px;">Récapitulatif de votre message :</p>
  <p style="white-space: pre-wrap; background: #f9fafb; padding: 16px; border-radius: 8px; font-size: 14px;">${escapeHtml(data.message)}</p>
  <p style="margin-top: 24px;">À bientôt,<br /><strong>L'équipe jumpUjob</strong></p>
</body>
</html>
`
}

function buildConfirmationText(data: ContactRequestData, typeLabel: string): string {
  return [
    `Bonjour ${data.name},`,
    '',
    `Nous avons bien reçu votre ${typeLabel} et reviendrons vers vous sous 48h ouvrées.`,
    '',
    'Récapitulatif de votre message :',
    data.message,
    '',
    'À bientôt,',
    "L'équipe jumpUjob",
  ].join('\n')
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}
