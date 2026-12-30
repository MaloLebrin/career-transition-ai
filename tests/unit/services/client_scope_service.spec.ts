import Organization from '#models/organization'
import User from '#models/user'
import { clientAccountsScope, clientOrganizationsScope } from '#services/client_scope_service'
import {
  createAdvisor,
  createB2cCandidate,
  createInHouseExpert,
  createPlatformOrganization,
} from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('client_scope_service (#220)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('organisations : toutes sauf la plateforme', async ({ assert }) => {
    const platform = await createPlatformOrganization()
    const { organizationId } = await createAdvisor()

    const found = await Organization.query().where(clientOrganizationsScope(platform.id))

    const ids = found.map(({ id }) => id)
    assert.include(ids, organizationId)
    assert.notInclude(ids, platform.id)
  })

  test('comptes : désactivés compris, ni équipe interne ni particuliers', async ({ assert }) => {
    const platform = await createPlatformOrganization()
    const disabled = await createAdvisor()
    await disabled.merge({ disabledAt: DateTime.now() }).save()
    const expert = await createInHouseExpert()
    const { user: particulier } = await createB2cCandidate()

    const found = await User.query().where(clientAccountsScope(platform.id))

    const ids = found.map(({ id }) => id)
    assert.include(ids, disabled.id)
    assert.notInclude(ids, expert.id)
    assert.notInclude(ids, particulier.id)
  })
})
