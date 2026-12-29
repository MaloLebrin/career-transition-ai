import { MailService } from '#services/mail/mail_service'
import type { MailMessage, MailProvider } from '#services/mail/types'
import app from '@adonisjs/core/services/app'

/**
 * Faux fournisseur d'emails pour les specs `functional` conseiller / admin.
 *
 * Les invitations et liens d'onboarding passent par `OnboardingMailService`,
 * résolu par le conteneur : on y substitue un `MailService` branché sur ce
 * fournisseur, qui **enregistre** les messages au lieu de les envoyer. Les
 * specs assertent ainsi le destinataire et le lien, sans réseau (Resend) ni
 * bruit console.
 *
 * ```ts
 * const mails = fakeMail()
 * try { ... } finally { restoreMail() }
 * ```
 */
export class RecordingMailProvider implements MailProvider {
  sent: MailMessage[] = []
  /** Panne du fournisseur : les envois suivants échouent. */
  failing = false

  async send(message: MailMessage): Promise<void> {
    if (this.failing) throw new Error('provider down')
    this.sent.push(message)
  }

  /** Destinataires (emails) de tous les messages, dans l'ordre d'envoi. */
  recipients(): string[] {
    return this.sent.flatMap((m) => (Array.isArray(m.to) ? m.to : [m.to]).map((a) => a.email))
  }

  /**
   * Secret du lien `/onboarding/:token` du message `index`. La base n'en garde
   * que l'empreinte : comparer `OnboardingToken.hash(secret)` à `token.token`.
   */
  onboardingSecret(index = 0): string {
    const match = (this.sent[index]?.text ?? '').match(/\/onboarding\/([0-9a-f]{64})\b/)
    if (!match) throw new Error(`Aucun lien d'onboarding dans le message ${index}`)
    return match[1]
  }

  /** Secret du lien de vérification d'e-mail du message `index` (#98). */
  emailVerificationSecret(index = 0): string {
    const match = (this.sent[index]?.text ?? '').match(/\/auth\/verify-email\/([0-9a-f]{64})\b/)
    if (!match) throw new Error(`Aucun lien de vérification d'e-mail dans le message ${index}`)
    return match[1]
  }

  /** Secret du lien « mot de passe oublié » du message `index` (#68). */
  passwordResetSecret(index = 0): string {
    const match = (this.sent[index]?.text ?? '').match(/\/auth\/password-reset\/([0-9a-f]{64})\b/)
    if (!match) throw new Error(`Aucun lien de réinitialisation dans le message ${index}`)
    return match[1]
  }
}

export function fakeMail(): RecordingMailProvider {
  const provider = new RecordingMailProvider()
  app.container.swap(MailService, () => MailService.withProvider(provider))
  return provider
}

export function restoreMail(): void {
  app.container.restore(MailService)
}
