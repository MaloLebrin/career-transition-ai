import type { MailAddress, MailMessage, MailProvider } from '#services/mail/types'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'

/** `claire@example.com` → `c***@example.com` ; le nom n'est jamais écrit. */
export function redactAddress(address: MailAddress): string {
  const [local, domain] = address.email.split('@')
  if (!domain) return '***'
  return `${local.slice(0, 1)}***@${domain}`
}

function formatAddress(address: MailAddress): string {
  return address.name ? `${address.name} <${address.email}>` : address.email
}

/** Type d'e-mail (`metadata.kind`, ex. `password_reset`) : seule trace du contenu en mode masqué. */
function messageKind(message: MailMessage): string {
  const kind = message.metadata?.kind
  return typeof kind === 'string' && kind.trim() ? kind : 'inconnu'
}

type ConsoleMailProviderOptions = {
  /**
   * Mode masqué (#177), par défaut partout sauf en développement : seuls
   * l'adresse réduite (`c***@domaine`), le type d'e-mail et la longueur du
   * texte sont journalisés. Ni nom, ni sujet (une demande de contact y met le
   * nom de l'expéditeur), ni corps (« Bonjour <nom> », coordonnées, liens
   * porteurs de jetons) : les journaux de l'hébergeur et les breadcrumbs
   * Sentry ne reçoivent aucune donnée personnelle ni jeton de prise de compte.
   */
  redact?: boolean
}

/** Écrit les e-mails dans le journal Adonis au lieu de les envoyer. */
export class ConsoleMailProvider implements MailProvider {
  readonly simulated = true
  private readonly redact: boolean

  constructor(options: ConsoleMailProviderOptions = {}) {
    this.redact = options.redact ?? !app.inDev
  }

  async send(message: MailMessage): Promise<void> {
    const toList = Array.isArray(message.to) ? message.to : [message.to]

    if (this.redact) {
      logger.info(
        '[Mail] to=%s kind=%s textLength=%d (contenu masqué)',
        toList.map(redactAddress).join(', '),
        messageKind(message),
        message.text?.length ?? 0
      )
      return
    }

    logger.info('[Mail] to=%s subject=%s', toList.map(formatAddress).join(', '), message.subject)
    if (message.text) {
      logger.info('[Mail] text=%s', message.text)
    }
  }
}
