import type { MailAddress } from '#services/mail/types'
import env from '#start/env'
import app from '@adonisjs/core/services/app'

/** Expéditeur de test de Resend, hors production et sans `MAIL_FROM_EMAIL`. */
export const DEV_FROM_ADDRESS: MailAddress = { email: 'onboarding@resend.dev', name: 'jumpUjob' }

/**
 * Expéditeur des e-mails transactionnels (#177) : `MAIL_FROM_EMAIL` (+
 * `MAIL_FROM_NAME`). Hors production, repli unique sur `DEV_FROM_ADDRESS` :
 * aucun service n'a son propre repli (#221). En production, `config/mail.ts` refuse déjà de
 * démarrer sans `MAIL_FROM_EMAIL` ; l'erreur ci-dessous n'est qu'un filet.
 */
export function resolveFromAddress(): MailAddress {
  const email = String(env.get('MAIL_FROM_EMAIL') ?? '').trim()
  const name = String(env.get('MAIL_FROM_NAME') ?? '').trim()

  if (email) {
    return { email, name: name || undefined }
  }

  if (!app.inProduction) {
    return DEV_FROM_ADDRESS
  }

  throw new Error('MAIL_FROM_EMAIL is required in production to send emails.')
}
