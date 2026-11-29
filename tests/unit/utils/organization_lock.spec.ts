import { createOrganization } from '#tests/support/actors'
import { lockOrganization } from '#utils/organization_lock'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

/**
 * Le blocage effectif entre deux connexions est couvert par
 * `tests/functional/concurrency/licenses.spec.ts` : sous la transaction
 * globale de la suite unit, toutes les requêtes partagent une connexion.
 */
test.group('lockOrganization (#173)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('rend l’organisation verrouillée dans la transaction, null si absente', async ({
    assert,
  }) => {
    const org = await createOrganization()

    const locked = await db.transaction((trx) => lockOrganization(trx, org.id))
    assert.equal(locked?.id, org.id)

    const missing = await db.transaction((trx) => lockOrganization(trx, 999_999_999))
    assert.isNull(missing)
  })

  test('pose un FOR NO KEY UPDATE sur la ligne organizations', async ({ assert }) => {
    const org = await createOrganization()
    const knex = db.connection().getWriteClient()
    const queries: string[] = []
    const listener = (event: { sql: string }) => queries.push(event.sql.toLowerCase())
    knex.on('query', listener)
    try {
      await db.transaction((trx) => lockOrganization(trx, org.id))
    } finally {
      knex.removeListener('query', listener)
    }
    assert.isTrue(
      queries.some((sql) => sql.includes('"organizations"') && sql.includes('for no key update'))
    )
  })
})
