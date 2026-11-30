import shieldConfig from '#config/shield'
import { STRIPE_WEBHOOK_PATH } from '#shared/constants/billing'
import { CLIENT_ERRORS_PATH } from '#shared/constants/error_tracking'
import { test } from '@japa/runner'

/**
 * `config/shield.ts` : seuls le webhook Stripe (#104) et la balise des erreurs
 * React (#178) sont exemptés de CSRF.
 */
test.group('config/shield', () => {
  test('CSRF : seuls le webhook Stripe et les erreurs React sont exemptés, les méthodes mutantes restent protégées', ({
    assert,
  }) => {
    assert.deepEqual(shieldConfig.csrf.exceptRoutes, [STRIPE_WEBHOOK_PATH, CLIENT_ERRORS_PATH])
    assert.sameMembers(shieldConfig.csrf.methods ?? [], ['POST', 'PUT', 'PATCH', 'DELETE'])
  })
})
