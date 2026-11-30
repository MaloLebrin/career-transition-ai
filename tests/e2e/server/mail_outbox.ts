import { MailService } from '#services/mail/mail_service'
import type { MailAddress, MailMessage } from '#services/mail/types'

/** E-mail capturé par le harnais E2E, tel que le renvoie `GET /__e2e/mails`. */
export interface CapturedMail {
  to: string[]
  subject: string
  text: string
  /** Liens absolus trouvés dans le texte et le HTML, dans l'ordre d'apparition. */
  links: string[]
  sentAt: string
}

const outbox: CapturedMail[] = []

function recipients(to: MailAddress | MailAddress[]): string[] {
  return (Array.isArray(to) ? to : [to]).map((address) => address.email.toLowerCase())
}

function extractLinks(message: MailMessage): string[] {
  const source = `${message.text ?? ''}\n${message.html ?? ''}`
  const links = source.match(/https?:\/\/[^\s"'<>)]+/g) ?? []
  return [...new Set(links)]
}

/**
 * Détourne tous les envois vers une boîte en mémoire. `MailService` est souvent
 * instancié par `new MailService()` (services, jobs) : un swap du conteneur ne
 * suffirait pas, d'où le remplacement de `send` sur le prototype — uniquement
 * dans le process du serveur E2E, jamais dans le code de l'application.
 */
export function captureOutgoingMails(): void {
  MailService.prototype.send = async function send(message: MailMessage) {
    outbox.push({
      to: recipients(message.to),
      subject: message.subject,
      text: message.text ?? '',
      links: extractLinks(message),
      sentAt: new Date().toISOString(),
    })
  }
}

export function mailsFor(email?: string): CapturedMail[] {
  if (!email) return [...outbox]
  const wanted = email.toLowerCase()
  return outbox.filter((mail) => mail.to.includes(wanted))
}

export function clearOutbox(): void {
  outbox.length = 0
}
