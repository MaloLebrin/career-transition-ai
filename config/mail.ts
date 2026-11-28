import env from '#start/env'
import app from '@adonisjs/core/services/app'

/**
 * Envoi d'e-mails (voir docs/MAIL.md), issues #19 et #177.
 *
 * En production :
 * - `MAIL_PROVIDER=resend` est exigé. Le fournisseur `console` écrit les
 *   e-mails dans les journaux (destinataire et liens de prise de contrôle de
 *   compte) : il n'est accepté qu'avec `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true`
 *   (tests de fumée, dépannage), et sa sortie est alors masquée ;
 * - `MAIL_FROM_EMAIL` est exigé au démarrage, pas au premier envoi ;
 * - Resend n'envoie qu'avec un domaine vérifié : sans lui, l'envoi est
 *   restreint à l'adresse du compte et les testeurs ne reçoivent rien, sans
 *   erreur visible côté serveur avant le premier envoi.
 */
export const MAIL_PRODUCTION_ENV = [
  'MAIL_PROVIDER',
  'RESEND_API_KEY',
  'MAIL_FROM_EMAIL',
  'MAIL_ALLOW_CONSOLE_IN_PRODUCTION',
] as const

type MailProductionEnv = (typeof MAIL_PRODUCTION_ENV)[number]

/** Problèmes de configuration qui empêcheraient un envoi sûr en production. */
export function mailProductionErrors(
  read: (name: MailProductionEnv) => string | boolean | undefined
): string[] {
  const errors: string[] = []
  const provider = read('MAIL_PROVIDER') ?? 'console'

  if (provider !== 'resend') {
    const allowed = String(read('MAIL_ALLOW_CONSOLE_IN_PRODUCTION') ?? '').trim() === 'true'
    if (!allowed) {
      errors.push(
        `MAIL_PROVIDER=${provider} refusé : les e-mails (destinataires, liens de connexion) ` +
          'finiraient dans les journaux ; utiliser resend, ou MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true ' +
          'pour un test de fumée'
      )
    }
  } else if (!String(read('RESEND_API_KEY') ?? '').trim()) {
    errors.push('RESEND_API_KEY manquante')
  }

  const from = String(read('MAIL_FROM_EMAIL') ?? '')
    .trim()
    .toLowerCase()
  if (!from) {
    errors.push('MAIL_FROM_EMAIL manquante')
  } else if (provider === 'resend' && from.endsWith('@resend.dev')) {
    errors.push(
      'MAIL_FROM_EMAIL en @resend.dev : domaine non vérifié, envoi restreint à l’adresse du compte Resend'
    )
  }
  return errors
}

const errors = mailProductionErrors((name) => env.get(name))
if (app.inProduction && errors.length > 0) {
  throw new Error(`Mail : ${errors.join(' ; ')} (voir docs/MAIL.md)`)
}

const mailConfig = {
  provider: env.get('MAIL_PROVIDER') ?? 'console',
}

export default mailConfig
