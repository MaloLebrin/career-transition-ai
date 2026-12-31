import { ConsoleMailProvider } from '#services/mail/providers/console_mail_provider'
import { ResendMailProvider } from '#services/mail/providers/resend_mail_provider'
import type { MailMessage, MailProvider } from '#services/mail/types'
import env from '#start/env'
import { inject } from '@adonisjs/core'

type MailProviderName = 'console' | 'resend'

function resolveProviderName(): MailProviderName {
  return env.get('MAIL_PROVIDER') ?? 'console'
}

function createProvider(name: MailProviderName): MailProvider {
  switch (name) {
    case 'console':
      return new ConsoleMailProvider()
    case 'resend':
      return new ResendMailProvider()
    default:
      return new ConsoleMailProvider()
  }
}

/**
 * Very small abstraction around outbound email.
 * - Provider is chosen via MAIL_PROVIDER (default: console)
 * - The rest of the app should only depend on MailService, not provider SDKs.
 */
@inject()
export class MailService {
  private provider: MailProvider

  constructor() {
    this.provider = createProvider(resolveProviderName())
  }

  /**
   * Helper for tests / special cases where you want to override
   * the underlying provider without relying on DI/container.
   */
  static withProvider(provider: MailProvider): MailService {
    const svc = new MailService()
    svc.provider = provider
    return svc
  }

  /** Faux si le fournisseur ne remet rien au destinataire (`console`, mode test de Resend). */
  get canDeliver(): boolean {
    return !this.provider.simulated
  }

  async send(message: MailMessage): Promise<void> {
    await this.provider.send(message)
  }
}
