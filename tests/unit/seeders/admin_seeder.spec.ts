import AdminSeeder, { PLATFORM_ORG_SLUG } from '#database/seeders/admin_seeder'
import Organization from '#models/organization'
import User from '#models/user'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { overrideEnv } from '#tests/utils/env'
import hash from '@adonisjs/core/services/hash'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

const ADMIN_EMAIL = 'super.admin@example.test'
const ADMIN_PASSWORD = 'test-seed-password-for-admin-seeder-spec'

const seed = () => new AdminSeeder(db.connection()).run()
const superAdmins = () => User.query().where('role', USERS_ROLES.SUPER_ADMIN)

test.group('AdminSeeder', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => overrideEnv({ ADMIN_PASSWORD, ADMIN_EMAIL }))

  test('refuse {name} absent ou vide, sans rien écrire')
    .with([
      { name: 'ADMIN_PASSWORD', value: undefined },
      { name: 'ADMIN_PASSWORD', value: '   \t  ' },
      { name: 'ADMIN_EMAIL', value: undefined },
      { name: 'ADMIN_EMAIL', value: '   \t  ' },
    ])
    .run(async ({ assert, cleanup }, { name, value }) => {
      cleanup(overrideEnv({ [name]: value }))

      await assert.rejects(seed, new RegExp(name))
      assert.lengthOf(await superAdmins(), 0)
      assert.isNull(await Organization.findBy('slug', PLATFORM_ORG_SLUG))
    })

  test('crée l’organisation plateforme et le super admin de ADMIN_EMAIL', async ({
    assert,
    cleanup,
  }) => {
    cleanup(overrideEnv({ ADMIN_EMAIL: ' Super.Admin@Example.test ' }))
    await seed()

    const organization = await Organization.findByOrFail('slug', PLATFORM_ORG_SLUG)
    assert.isTrue(organization.isPlatform, 'l’organisation seedée est la plateforme (#92)')
    const user = await User.findByOrFail('email', ADMIN_EMAIL)
    assert.equal(user.role, USERS_ROLES.SUPER_ADMIN)
    assert.equal(user.organizationId, organization.id)
    assert.isTrue(await hash.verify(user.password, ADMIN_PASSWORD))
  })

  test('relancé, ne duplique rien et ne renomme ni l’organisation ni le compte', async ({
    assert,
  }) => {
    await seed()
    const organization = await Organization.findByOrFail('slug', PLATFORM_ORG_SLUG)
    await organization.merge({ name: 'Nom choisi', logoUrl: 'https://example.test/l.png' }).save()
    const account = await User.findByOrFail('email', ADMIN_EMAIL)
    await account.merge({ name: 'Nom du compte' }).save()

    await seed()

    const organizations = await Organization.query().where('slug', PLATFORM_ORG_SLUG)
    assert.lengthOf(organizations, 1)
    assert.equal(organizations[0].name, 'Nom choisi')
    assert.equal(organizations[0].logoUrl, 'https://example.test/l.png')
    const admins = await superAdmins()
    assert.lengthOf(admins, 1)
    assert.equal(admins[0].name, 'Nom du compte')
  })

  test('un nouveau ADMIN_PASSWORD remplace le mot de passe du super admin', async ({
    assert,
    cleanup,
  }) => {
    await seed()
    cleanup(overrideEnv({ ADMIN_PASSWORD: 'rotated-admin-seeder-password' }))
    await seed()

    const user = await User.findByOrFail('email', ADMIN_EMAIL)
    assert.isTrue(await hash.verify(user.password, 'rotated-admin-seeder-password'))
    assert.isFalse(await hash.verify(user.password, ADMIN_PASSWORD))
  })

  test('ADMIN_EMAIL différent du super admin existant : refus, compte intact', async ({
    assert,
    cleanup,
  }) => {
    await seed()
    cleanup(
      overrideEnv({ ADMIN_EMAIL: 'faute@example.test', ADMIN_PASSWORD: 'autre-mot-de-passe' })
    )

    await assert.rejects(seed, /ADMIN_EMAIL ne correspond pas/)

    const admins = await superAdmins()
    assert.deepEqual(
      admins.map((user) => user.email),
      [ADMIN_EMAIL]
    )
    assert.isTrue(await hash.verify(admins[0].password, ADMIN_PASSWORD))
  })
})
