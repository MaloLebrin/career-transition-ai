import Organization from '#models/organization'
import { OrganizationSlugAlreadyUsedError } from '#exceptions/organization_errors'
import OrganizationNameAlreadyUsedException from '#exceptions/organization_name_already_used_exception'
import { AuthService } from '#services/auth_service'
import { OrganizationsService } from '#services/organizations_service'
import { SuperAdminOrganizationsService } from '#services/super_admin_organizations_service'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { createPlatformOrganization } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Courses sur le nom et le slug d'une organisation (#223) : aucun index unique
 * sur le nom (des doublons peuvent déjà exister), donc un verrou sérialise les
 * écritures. Suite `functional` : une connexion du pool par appel.
 */
const noMail = { sendSetPasswordLink: async () => {} } as any

const register = (organizationName: string, index: number) =>
  new AuthService().register({
    email: `course${index}@example.com`,
    password: 'secret123',
    name: `Conseiller ${index}`,
    role: USERS_ROLES.ADMIN,
    organizationName,
  })

function refusals(results: PromiseSettledResult<unknown>[]): unknown[] {
  return results.filter((r) => r.status === 'rejected').map((r) => r.reason)
}

test.group('Concurrence — nom et slug d’organisation (#223)', (group) => {
  group.each.setup(() => truncateDb())

  test('inscription, création et renommage simultanés vers le même nom : un seul passe', async ({
    assert,
  }) => {
    const platform = await createPlatformOrganization()
    const superAdminService = new SuperAdminOrganizationsService(noMail)
    const [first, second] = await Promise.all([
      Organization.create({ name: 'Premier', slug: 'premier' }),
      Organization.create({ name: 'Second', slug: 'second' }),
    ])

    const results = await Promise.allSettled([
      register('Cabinet Horizon', 1),
      superAdminService.createOrganizationWithOwner({
        organizationName: 'cabinet horizon',
        ownerName: 'Propriétaire',
        ownerEmail: 'course2@example.com',
      }),
      new OrganizationsService().update(first.id, { name: 'CABINET HORIZON' }),
      superAdminService.update(platform.id, second.id, { name: ' Cabinet horizon ' }),
    ])

    const errors = refusals(results)
    assert.lengthOf(errors, 3)
    errors.map((error) => assert.instanceOf(error, OrganizationNameAlreadyUsedException))
    const rows = await Organization.query().whereRaw('LOWER(name) = ?', ['cabinet horizon'])
    assert.lengthOf(rows, 1)
  })

  test('slug généré : noms différents, même slug de base → tous créés, slugs distincts', async ({
    assert,
  }) => {
    const names = ['Cabinet Horizon', 'Cabinet Horizon!', 'Cabinet-Horizon', 'Cabinet  Horizon']

    const results = await Promise.allSettled(names.map(register))

    assert.deepEqual(refusals(results), [])
    const organizations = await Organization.all()
    const slugs = organizations.map((organization) => organization.slug)
    assert.sameMembers(slugs, [
      'cabinet-horizon',
      'cabinet-horizon-2',
      'cabinet-horizon-3',
      'cabinet-horizon-4',
    ])
  })

  test('même slug explicite demandé deux fois : un seul passe, l’autre reçoit l’erreur métier', async ({
    assert,
  }) => {
    const organizations = await Promise.all([
      Organization.create({ name: 'Premier', slug: 'premier' }),
      Organization.create({ name: 'Second', slug: 'second' }),
    ])

    const results = await Promise.allSettled(
      organizations.map(({ id }) => new OrganizationsService().update(id, { slug: 'horizon' }))
    )

    const errors = refusals(results)
    assert.lengthOf(errors, 1)
    assert.instanceOf(errors[0], OrganizationSlugAlreadyUsedError)
  })
})
