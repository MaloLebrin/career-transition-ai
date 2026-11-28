import type { MailAddress, MailMessage, MailProvider } from '#services/mail/types'
import app from '@adonisjs/core/services/app'

/** Remplace chaque lien du texte journalisé : jetons d'onboarding, de réinitialisation… */
export const REDACTED_LINK = '[lien masqué]'

const URL_PATTERN = /https?:\/\/\S+/g

/** `claire@example.com` → `c***@example.com` ; le nom n'est jamais écrit. */
export function redactAddress(address: MailAddress): string {
  const [local, domain] = address.email.split('@')
  if (!domain) return '***'
  return `${local.slice(0, 1)}***@${domain}`
}

export function redactLinks(text: string): string {
  return text.replace(URL_PATTERN, REDACTED_LINK)
}

function formatAddress(address: MailAddress): string {
  return address.name ? `${address.name} <${address.email}>` : address.email
}

type ConsoleMailProviderOptions = {
  /**
   * Masque l'adresse (et le nom) du destinataire et les liens du texte
   * (#177). Par défaut, partout sauf en développement : en production (avec
   * `MAIL_ALLOW_CONSOLE_IN_PRODUCTION`) les journaux de l'hébergeur et les
   * breadcrumbs Sentry ne reçoivent ni PII ni jeton de prise de compte.
   */
  redact?: boolean
}

export class ConsoleMailProvider implements MailProvider {
  private readonly redact: boolean

  constructor(options: ConsoleMailProviderOptions = {}) {
    this.redact = options.redact ?? !app.inDev
  }

  async send(message: MailMessage): Promise<void> {
    const toList = Array.isArray(message.to) ? message.to : [message.to]
    const to = toList.map((t) => (this.redact ? redactAddress(t) : formatAddress(t))).join(', ')
    // Intentionally minimal, provider-agnostic
    console.info('[Mail] to=%s subject=%s', to, message.subject)
    if (message.text) {
      console.info('[Mail] text=%s', this.redact ? redactLinks(message.text) : message.text)
    }
  }
}
