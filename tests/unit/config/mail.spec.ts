import { mailProductionErrors } from '#config/mail'
import { test } from '@japa/runner'

/** Garde de démarrage de l'envoi d'e-mails en production (issues #19, #177). */
function errorsFor(values: Record<string, string | boolean | undefined>) {
  return mailProductionErrors((name) => values[name])
}

const RESEND_OK = {
  MAIL_PROVIDER: 'resend',
  RESEND_API_KEY: 're_123',
  MAIL_FROM_EMAIL: 'no-reply@mon-domaine.fr',
}

const CONSOLE_ALLOWED = {
  MAIL_PROVIDER: 'console',
  MAIL_ALLOW_CONSOLE_IN_PRODUCTION: 'true',
  MAIL_FROM_EMAIL: 'onboarding@resend.dev',
}

test.group('config/mail — mailProductionErrors', () => {
  test('aucune erreur avec Resend et un domaine vérifié', ({ assert }) => {
    assert.deepEqual(errorsFor(RESEND_OK), [])
  })

  test('exige RESEND_API_KEY', ({ assert }) => {
    assert.deepEqual(errorsFor({ ...RESEND_OK, RESEND_API_KEY: '  ' }), [
      'RESEND_API_KEY manquante',
    ])
  })

  test('exige MAIL_FROM_EMAIL', ({ assert }) => {
    assert.deepEqual(errorsFor({ ...RESEND_OK, MAIL_FROM_EMAIL: undefined }), [
      'MAIL_FROM_EMAIL manquante',
    ])
  })

  test('refuse un expéditeur @resend.dev (domaine non vérifié)', ({ assert }) => {
    const [error] = errorsFor({ ...RESEND_OK, MAIL_FROM_EMAIL: 'Onboarding@Resend.dev' })
    assert.match(error, /resend\.dev/)
  })
})

/**
 * #177 : le fournisseur console écrit destinataires et liens de prise de
 * contrôle de compte dans les journaux. Il ne démarre plus en production
 * qu'avec un drapeau explicite, et `MAIL_FROM_EMAIL` est exigé au démarrage.
 */
test.group('config/mail — console refusé en production (#177)', () => {
  test('MAIL_PROVIDER=console sans drapeau → démarrage refusé', ({ assert }) => {
    const errors = errorsFor({ MAIL_PROVIDER: 'console', MAIL_FROM_EMAIL: 'a@b.fr' })
    assert.lengthOf(errors, 1)
    assert.match(errors[0], /MAIL_PROVIDER=console refusé/)
    assert.match(errors[0], /MAIL_ALLOW_CONSOLE_IN_PRODUCTION/)
  })

  test('MAIL_PROVIDER absent (défaut console) → démarrage refusé, MAIL_FROM_EMAIL exigé', ({
    assert,
  }) => {
    const errors = errorsFor({})
    assert.lengthOf(errors, 2)
    assert.match(errors[0], /MAIL_PROVIDER=console refusé/)
    assert.equal(errors[1], 'MAIL_FROM_EMAIL manquante')
  })

  test('drapeau à false → toujours refusé', ({ assert }) => {
    assert.lengthOf(errorsFor({ ...CONSOLE_ALLOWED, MAIL_ALLOW_CONSOLE_IN_PRODUCTION: false }), 1)
    assert.lengthOf(errorsFor({ ...CONSOLE_ALLOWED, MAIL_ALLOW_CONSOLE_IN_PRODUCTION: 'false' }), 1)
  })

  test('drapeau explicite (chaîne ou booléen) → console accepté', ({ assert }) => {
    assert.deepEqual(errorsFor(CONSOLE_ALLOWED), [])
    assert.deepEqual(errorsFor({ ...CONSOLE_ALLOWED, MAIL_ALLOW_CONSOLE_IN_PRODUCTION: true }), [])
  })

  test('console accepté mais sans MAIL_FROM_EMAIL → démarrage refusé', ({ assert }) => {
    assert.deepEqual(errorsFor({ ...CONSOLE_ALLOWED, MAIL_FROM_EMAIL: ' ' }), [
      'MAIL_FROM_EMAIL manquante',
    ])
  })

  test('console : pas d’exigence de RESEND_API_KEY ni de domaine vérifié', ({ assert }) => {
    assert.deepEqual(errorsFor({ ...CONSOLE_ALLOWED, RESEND_API_KEY: undefined }), [])
  })
})
