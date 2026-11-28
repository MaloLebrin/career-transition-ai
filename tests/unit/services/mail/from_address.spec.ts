import { resolveFromAddress } from '#services/mail/from_address'
import { withEnv } from '#tests/utils/env'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'

/**
 * Expéditeur unique des services mail (#177) : une seule fonction au lieu de
 * quatre copies. En production, `config/mail.ts` refuse déjà de démarrer sans
 * `MAIL_FROM_EMAIL` ; l'erreur à l'envoi reste un filet.
 */
const FALLBACK = { email: 'onboarding@resend.dev', name: 'Onboarding' }

/** Simule la production le temps d'un test (getter de l'instance `app`). */
function asProduction(cleanup: (fn: () => void) => void) {
  Object.defineProperty(app, 'inProduction', { configurable: true, get: () => true })
  cleanup(() => {
    delete (app as unknown as Record<string, unknown>).inProduction
  })
}

test.group('resolveFromAddress', () => {
  test('MAIL_FROM_EMAIL et MAIL_FROM_NAME, espaces retirés', async ({ assert }) => {
    const from = await withEnv(
      { MAIL_FROM_EMAIL: ' no-reply@mon-domaine.fr ', MAIL_FROM_NAME: ' jumpUjob ' },
      () => resolveFromAddress(FALLBACK)
    )
    assert.deepEqual(from, { email: 'no-reply@mon-domaine.fr', name: 'jumpUjob' })
  })

  test('nom vide → pas de nom', async ({ assert }) => {
    const from = await withEnv(
      { MAIL_FROM_EMAIL: 'no-reply@mon-domaine.fr', MAIL_FROM_NAME: '  ' },
      () => resolveFromAddress(FALLBACK)
    )
    assert.deepEqual(from, { email: 'no-reply@mon-domaine.fr', name: undefined })
  })

  test('hors production, sans MAIL_FROM_EMAIL : repli propre au service', async ({ assert }) => {
    const from = await withEnv({ MAIL_FROM_EMAIL: undefined, MAIL_FROM_NAME: undefined }, () =>
      resolveFromAddress(FALLBACK)
    )
    assert.deepEqual(from, FALLBACK)
  })

  test('en production, sans MAIL_FROM_EMAIL : erreur, jamais le repli', async ({
    assert,
    cleanup,
  }) => {
    asProduction(cleanup)
    assert.isTrue(app.inProduction)
    await assert.rejects(
      () => withEnv({ MAIL_FROM_EMAIL: undefined }, async () => resolveFromAddress(FALLBACK)),
      /MAIL_FROM_EMAIL is required in production/
    )
  })
})
