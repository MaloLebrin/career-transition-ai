import type PasswordResetToken from '#models/password_reset_token'
import { PASSWORD_RESET_TOKEN_TTL_MINUTES } from '#models/password_reset_token'
import type User from '#models/user'
import { MailService } from '#services/mail/mail_service'
import { resolveFromAddress } from '#services/mail/from_address'
import type { MailAddress } from '#services/mail/types'
import { appUrl } from '#utils/app_url'
import { inject } from '@adonisjs/core'

const FROM_FALLBACK: MailAddress = { email: 'security@resend.dev', name: 'Sécurité' }

/**
 * E-mails liés au mot de passe (#68) : lien de réinitialisation et
 * confirmation de changement. Le lien vient d'`APP_URL`, jamais de la requête.
 */
@inject()
export class PasswordMailService {
  constructor(private mail: MailService) {}

  public async sendResetLink({
    user,
    token,
  }: {
    user: User
    token: PasswordResetToken
  }): Promise<void> {
    if (!token.plainToken) {
      throw new Error('Password reset secret is only available right after createForUser().')
    }
    const link = appUrl(`/auth/password-reset/${token.plainToken}`)

    await this.mail.send({
      from: resolveFromAddress(FROM_FALLBACK),
      to: { email: user.email, name: user.name },
      subject: 'Réinitialisez votre mot de passe',
      text: [
        `Bonjour ${user.name},`,
        '',
        'Une réinitialisation du mot de passe de votre compte a été demandée. Cliquez sur ce lien pour en choisir un nouveau :',
        link,
        '',
        `Ce lien est valable ${PASSWORD_RESET_TOKEN_TTL_MINUTES} minutes et ne sert qu’une fois.`,
        'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe actuel reste valable.',
      ].join('\n'),
      tags: ['password_reset'],
      metadata: { kind: 'password_reset', userId: user.id },
    })
  }

  public async sendPasswordChanged({ user }: { user: User }): Promise<void> {
    await this.mail.send({
      from: resolveFromAddress(FROM_FALLBACK),
      to: { email: user.email, name: user.name },
      subject: 'Votre mot de passe a été modifié',
      text: [
        `Bonjour ${user.name},`,
        '',
        'Le mot de passe de votre compte vient d’être modifié.',
        '',
        'Si vous n’êtes pas à l’origine de ce changement, réinitialisez-le immédiatement depuis cette page et prévenez votre conseiller :',
        appUrl('/auth/forgot-password'),
      ].join('\n'),
      tags: ['password_changed'],
      metadata: { kind: 'password_changed', userId: user.id },
    })
  }
}
