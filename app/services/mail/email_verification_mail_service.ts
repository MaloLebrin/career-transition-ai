import type OnboardingToken from '#models/onboarding_token'
import type User from '#models/user'
import { MailService } from '#services/mail/mail_service'
import { resolveFromAddress } from '#services/mail/from_address'
import { redactAddress } from '#services/mail/providers/console_mail_provider'
import type { MailAddress } from '#services/mail/types'
import { appUrl } from '#utils/app_url'
import { inject } from '@adonisjs/core'

/** Durée de validité du lien de vérification (#98) ; reprise dans le texte de l'e-mail. */
export const EMAIL_VERIFICATION_TOKEN_TTL_DAYS = 7

const FROM_FALLBACK: MailAddress = { email: 'onboarding@resend.dev', name: 'Inscription' }

/**
 * E-mail de vérification d'adresse des particuliers (#98). Le lien vient
 * d'`APP_URL`, jamais de la requête (#64), et ne porte que le secret du jeton
 * dont la base garde l'empreinte (#65).
 */
@inject()
export class EmailVerificationMailService {
  constructor(private mail: MailService) {}

  public async sendVerificationLink({
    user,
    token,
  }: {
    user: User
    token: OnboardingToken
  }): Promise<void> {
    if (!token.plainToken) {
      throw new Error('Email verification secret is only available right after createForUser().')
    }
    const link = appUrl(`/auth/verify-email/${token.plainToken}`)

    await this.mail.send({
      from: resolveFromAddress(FROM_FALLBACK),
      to: { email: user.email, name: user.name },
      subject: 'Confirmez votre adresse e-mail',
      text: [
        `Bonjour ${user.name},`,
        '',
        'Merci pour votre inscription. Cliquez sur ce lien pour confirmer votre adresse e-mail :',
        link,
        '',
        `Ce lien est valable ${EMAIL_VERIFICATION_TOKEN_TTL_DAYS} jours et ne sert qu’une fois.`,
        'Si vous n’êtes pas à l’origine de cette inscription, ignorez cet e-mail.',
      ].join('\n'),
      tags: ['email_verification'],
      metadata: { kind: 'email_verification', userId: user.id },
    })
  }

  /**
   * Changement d'e-mail (#143) : lien envoyé à la nouvelle adresse, qui ne
   * remplace l'ancienne qu'au clic.
   */
  public async sendEmailChangeLink({
    user,
    token,
  }: {
    user: User
    token: OnboardingToken
  }): Promise<void> {
    if (!token.plainToken || !token.newEmail) {
      throw new Error('Email change link needs a fresh token carrying the new address.')
    }
    const link = appUrl(`/auth/verify-email/${token.plainToken}`)

    await this.mail.send({
      from: resolveFromAddress(FROM_FALLBACK),
      to: { email: token.newEmail, name: user.name },
      subject: 'Confirmez votre nouvelle adresse e-mail',
      text: [
        `Bonjour ${user.name},`,
        '',
        'Vous avez demandé à utiliser cette adresse pour votre compte. Cliquez sur ce lien pour la confirmer :',
        link,
        '',
        'Votre adresse actuelle reste active tant que vous n’avez pas cliqué.',
        `Ce lien est valable ${EMAIL_VERIFICATION_TOKEN_TTL_DAYS} jours et ne sert qu’une fois.`,
        'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.',
      ].join('\n'),
      tags: ['email_change'],
      metadata: { kind: 'email_change', userId: user.id },
    })
  }

  /**
   * Avis envoyé à l'adresse actuelle dès la demande de changement. La nouvelle
   * adresse n'y figure que masquée (`n***@example.com`).
   */
  public async sendEmailChangeRequestedNotice({
    user,
    newEmail,
  }: {
    user: User
    newEmail: string
  }): Promise<void> {
    await this.mail.send({
      from: resolveFromAddress(FROM_FALLBACK),
      to: { email: user.email, name: user.name },
      subject: 'Demande de changement de votre adresse e-mail',
      text: [
        `Bonjour ${user.name},`,
        '',
        `Un changement d’adresse e-mail vient d’être demandé pour votre compte, vers ${redactAddress({ email: newEmail })}.`,
        'Votre adresse actuelle reste active tant que la nouvelle n’est pas confirmée.',
        '',
        'Si vous êtes à l’origine de cette demande, vous n’avez rien à faire avec cet e-mail.',
        'Sinon, connectez-vous, annulez la demande depuis votre profil et changez votre mot de passe, puis contactez-nous sans attendre.',
      ].join('\n'),
      tags: ['email_change_requested_notice'],
      metadata: { kind: 'email_change_requested_notice', userId: user.id },
    })
  }

  /**
   * Avis envoyé à l'ancienne adresse une fois la nouvelle confirmée (#143),
   * masquée comme dans l'avis de demande.
   */
  public async sendEmailChangedNotice({
    user,
    previousEmail,
  }: {
    user: User
    previousEmail: string
  }): Promise<void> {
    await this.mail.send({
      from: resolveFromAddress(FROM_FALLBACK),
      to: { email: previousEmail, name: user.name },
      subject: 'Votre adresse e-mail a été modifiée',
      text: [
        `Bonjour ${user.name},`,
        '',
        `L’adresse e-mail de votre compte est désormais ${redactAddress({ email: user.email })}.`,
        'Vous ne recevrez plus nos e-mails à cette adresse.',
        '',
        'Si vous n’êtes pas à l’origine de ce changement, contactez-nous sans attendre.',
      ].join('\n'),
      tags: ['email_changed_notice'],
      metadata: { kind: 'email_changed_notice', userId: user.id },
    })
  }
}
