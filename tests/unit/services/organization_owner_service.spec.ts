import { organizationOwnerIds } from '#services/organization_owner_service'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createCandidate,
  createOrganization,
  createUser,
} from '#tests/support/actors'
import { countQueries } from '#tests/utils/query_counter'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('organizationOwnerIds (#229)', (group) => {
  group.each.setup(async () => {
    await db.beginGlobalTransaction()
    return () => db.rollbackGlobalTransaction()
  })

  test('premier administrateur actif, même si d’autres comptes sont plus anciens', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    await createCandidate({ organization })
    await createAdvisor(organization)
    const disabled = await createAdmin(organization)
    await disabled.merge({ disabledAt: DateTime.now() }).save()
    const deleted = await createAdmin(organization)
    await deleted.merge({ deletedAt: DateTime.now() }).save()
    const owner = await createAdmin(organization)
    await createAdmin(organization)

    const owners = await organizationOwnerIds([organization.id])
    assert.deepEqual([...owners], [[organization.id, owner.id]])
  })

  test('sans administrateur actif, aucun propriétaire', async ({ assert }) => {
    const organization = await createOrganization()
    await createCandidate({ organization })
    await createAdvisor(organization)
    await createUser(USERS_ROLES.EXPERT, organization)

    const owners = await organizationOwnerIds([organization.id])
    assert.equal(owners.size, 0)
  })

  test('une seule requête pour plusieurs organisations, aucune sans organisation', async ({
    assert,
  }) => {
    const organizations = [await createOrganization(), await createOrganization()]
    const admins = [await createAdmin(organizations[0]), await createAdmin(organizations[1])]

    const queries = await countQueries(async () => {
      const owners = await organizationOwnerIds(organizations.map(({ id }) => id))
      assert.deepEqual(
        organizations.map(({ id }) => owners.get(id)),
        admins.map(({ id }) => id)
      )
    })
    assert.equal(queries, 1)
    assert.equal(await countQueries(() => organizationOwnerIds([])), 0)
  })
})
