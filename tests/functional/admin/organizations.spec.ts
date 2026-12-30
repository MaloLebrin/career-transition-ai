import Organization from '#models/organization'
import { EmployeeFactory } from '#database/factories/employee_factory'
import OnboardingToken from '#models/onboarding_token'
import User from '#models/user'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  fakeMail,
  type RecordingMailProvider,
  restoreMail,
} from '#tests/functional/conseiller/helpers'
import {
  createAdmin,
  createAdvisor,
  createCandidate,
  createEmployeeFor,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { assertFieldErrors, inertiaErrors } from '#tests/support/validation'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/**
 * Organisations clientes, côté super admin :
 * GET/POST /dashboard/super-admin/organizations, DELETE /dashboard/super-admin/organizations/:id
 */
const ORGS = '/dashboard/super-admin/organizations'
const SLUG_TAKEN = 'Ce slug est déjà utilisé par une autre organisation.'

type OrgItem = { id: number; ownerId: number | null; usersCount: number; employeesCount: number }

test.group('Super admin — organisations : liste', (group) => {
  group.each.setup(() => truncateDb())

  test('liste les organisations clientes avec leurs compteurs, hors organisation plateforme', async ({
    client,
    assert,
  }) => {
    const superAdmin = await createSuperAdmin()
    const advisor = await createAdvisor()
    const org = await Organization.findOrFail(advisor.organizationId)
    const owner = await createAdmin(org)
    await createEmployeeFor(advisor)
    const empty = await createOrganization()
    // Cabinet sans administrateur : le seul compte est un conseiller.
    const solo = await createAdvisor()

    const response = await client.get(ORGS).loginAs(superAdmin).withInertia()

    const props = assertPage(assert, response, 'dashboard/admin/organizations/Index', [
      'organizations',
    ])
    const items = props.organizations as OrgItem[]
    assert.sameMembers(
      items.map((o) => o.id),
      [org.id, empty.id, solo.organizationId]
    )
    // `ownerId` : premier admin actif (même créé après un conseiller), sinon personne (#229).
    assert.isNull(items.find((o) => o.id === solo.organizationId)!.ownerId)
    assert.include(items.find((o) => o.id === org.id)!, {
      ownerId: owner.id,
      usersCount: 2,
      employeesCount: 1,
    })
    assert.include(items.find((o) => o.id === empty.id)!, {
      ownerId: null,
      usersCount: 0,
      employeesCount: 0,
    })
  })

  /** Régression #229 : à défaut d'admin, le « propriétaire » pouvait être un candidat. */
  test('propriétaire : même règle sur la liste et sur la fiche, jamais un candidat ni un expert', async ({
    client,
    assert,
  }) => {
    const superAdmin = await createSuperAdmin()

    const withoutAdmin = await createOrganization()
    await createCandidate({ organization: withoutAdmin })
    const expert = await createAdvisor(withoutAdmin)
    await expert.merge({ role: USERS_ROLES.EXPERT }).save()

    const adminDisabled = await createOrganization()
    const former = await createAdmin(adminDisabled)
    await former.merge({ disabledAt: DateTime.now() }).save()
    await createCandidate({ organization: adminDisabled })

    const olderCandidate = await createOrganization()
    await createCandidate({ organization: olderCandidate })
    const admin = await createAdmin(olderCandidate)

    const list = await client.get(ORGS).loginAs(superAdmin).withInertia()
    const items = assertPage(assert, list, 'dashboard/admin/organizations/Index', ['organizations'])
      .organizations as OrgItem[]

    for (const [org, ownerId] of [
      [withoutAdmin, null],
      [adminDisabled, null],
      [olderCandidate, admin.id],
    ] as const) {
      assert.equal(items.find((o) => o.id === org.id)!.ownerId, ownerId)
      const show = await client.get(`${ORGS}/${org.id}`).loginAs(superAdmin).withInertia()
      const { organization } = assertPage(assert, show, 'dashboard/admin/organizations/Show', [
        'organization',
      ])
      assert.equal((organization as OrgItem).ownerId, ownerId)
    }
  })
})

test.group('Super admin — organisations : création', (group) => {
  let mails: RecordingMailProvider

  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    mails = fakeMail()
    return () => restoreMail()
  })

  test('crée l’organisation, son propriétaire admin et envoie le lien', async ({
    client,
    assert,
  }) => {
    const superAdmin = await createSuperAdmin()

    const response = await client
      .post(ORGS)
      .json({ name: 'Cabinet Nord', ownerName: 'Olivia Owner', ownerEmail: 'olivia@example.com' })
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', ORGS)
    assert.equal(
      response.flashMessage('success'),
      'Organisation créée. Email envoyé au propriétaire pour créer son mot de passe.'
    )

    const org = await Organization.findByOrFail('name', 'Cabinet Nord')
    assert.equal(org.slug, 'cabinet-nord')
    const owner = await User.findByOrFail('email', 'olivia@example.com')
    assert.equal(owner.organizationId, org.id)
    assert.equal(owner.role, USERS_ROLES.ADMIN)
    const token = await OnboardingToken.query().where('userId', owner.id).firstOrFail()
    assert.deepEqual(mails.recipients(), ['olivia@example.com'])
    assert.equal(OnboardingToken.hash(mails.onboardingSecret()), token.token)
  })

  test('refuse un email propriétaire déjà utilisé (flash error)', async ({
    client,
    assert,
    db,
  }) => {
    const superAdmin = await createSuperAdmin()
    const existing = await createAdvisor()

    const response = await client
      .post(ORGS)
      .header('referer', ORGS)
      .json({ name: 'Cabinet Sud', ownerName: 'X', ownerEmail: existing.email.toUpperCase() })
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', ORGS)
    assert.equal(response.flashMessage('error'), 'Cet email est déjà utilisé.')
    assert.deepEqual(inertiaErrors(response), { ownerEmail: ['Cet email est déjà utilisé.'] })
    await db.assertMissing('organizations', { name: 'Cabinet Sud' })
    assert.deepEqual(mails.sent, [])
  })

  test('refuse un nom d’organisation déjà pris (flash error)', async ({ client, assert }) => {
    const superAdmin = await createSuperAdmin()
    const taken = await createOrganization()

    const response = await client
      .post(ORGS)
      .json({ name: taken.name, ownerName: 'X', ownerEmail: 'nouveau@example.com' })
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(302)
    assert.equal(response.flashMessage('error'), 'Une organisation avec ce nom existe déjà.')
    assert.deepEqual(inertiaErrors(response), {
      name: ['Une organisation avec ce nom existe déjà.'],
    })
    const count = await Organization.query().where('name', taken.name).count('* as n')
    assert.equal(Number(count[0].$extras.n), 1)
    assert.isNull(await User.findBy('email', 'nouveau@example.com'))
  })

  test('refuse un nom qui ne diffère que par la casse ou les espaces de bord (#223)', async ({
    client,
    assert,
  }) => {
    const superAdmin = await createSuperAdmin()
    await Organization.create({ name: 'Cabinet Élan' })

    const response = await client
      .post(ORGS)
      .json({ name: '  cabinet élan ', ownerName: 'X', ownerEmail: 'nouveau@example.com' })
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(302)
    assert.deepEqual(inertiaErrors(response), {
      name: ['Une organisation avec ce nom existe déjà.'],
    })
    assert.isNull(await User.findBy('email', 'nouveau@example.com'))
  })

  test('refuse un slug déjà pris : erreur sous le champ, rien de créé (#223)', async ({
    client,
    assert,
    db,
  }) => {
    const superAdmin = await createSuperAdmin()
    await Organization.create({ name: 'Cabinet Est', slug: 'slug-pris' })

    const response = await client
      .post(ORGS)
      .header('referer', ORGS)
      .json({
        name: 'Cabinet Ouest',
        slug: 'slug-pris',
        ownerName: 'X',
        ownerEmail: 'nouveau@example.com',
      })
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', ORGS)
    assert.deepEqual(inertiaErrors(response), { slug: [SLUG_TAKEN] })
    assert.equal(response.flashMessage('error'), SLUG_TAKEN)
    await db.assertMissing('organizations', { name: 'Cabinet Ouest' })
    assert.isNull(await User.findBy('email', 'nouveau@example.com'))
    assert.deepEqual(mails.sent, [])
  })

  test('en JSON, une erreur métier répond 409 avec le message', async ({ client }) => {
    const superAdmin = await createSuperAdmin()
    const taken = await createOrganization()

    const response = await client
      .post(ORGS)
      .header('Accept', 'application/json')
      .json({ name: taken.name, ownerName: 'X', ownerEmail: 'nouveau@example.com' })
      .loginAs(superAdmin)
      .redirects(0)

    response.assertStatus(409)
    response.assertBody({ message: 'Une organisation avec ce nom existe déjà.' })
  })

  test('rejette les champs obligatoires manquants', async ({ client, assert, db }) => {
    const superAdmin = await createSuperAdmin()

    const response = await client
      .post(ORGS)
      .json({ ownerEmail: 'pas-un-email' })
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    assertFieldErrors(assert, response, ['name', 'ownerName', 'ownerEmail'])
    await db.assertCount('organizations', 1)
  })

  test('un admin ne peut pas créer d’organisation (403)', async ({ client, db }) => {
    const admin = await createAdmin()

    const response = await client
      .post(ORGS)
      .json({ name: 'Pirate', ownerName: 'X', ownerEmail: 'pirate@example.com' })
      .loginAs(admin)
      .redirects(0)

    response.assertStatus(403)
    await db.assertMissing('organizations', { name: 'Pirate' })
  })
})

test.group('Super admin — organisations : suppression', (group) => {
  group.each.setup(() => truncateDb())

  test('supprime une organisation vide', async ({ client, assert, db }) => {
    const superAdmin = await createSuperAdmin()
    const org = await createOrganization()

    const response = await client
      .delete(`${ORGS}/${org.id}`)
      .header('referer', ORGS)
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(303)
    response.assertHeader('location', ORGS)
    assert.equal(response.flashMessage('success'), 'Organisation supprimée.')
    await db.assertMissing('organizations', { id: org.id })
  })

  test('refuse de supprimer une organisation qui a encore des utilisateurs', async ({
    client,
    assert,
    db,
  }) => {
    const superAdmin = await createSuperAdmin()
    const org = await createOrganization()
    await createAdmin(org)

    const response = await client
      .delete(`${ORGS}/${org.id}`)
      .header('referer', ORGS)
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(303)
    response.assertHeader('location', ORGS)
    assert.equal(
      response.flashMessage('error'),
      'Impossible de supprimer une organisation qui compte encore des utilisateurs ou des talents.'
    )
    await db.assertHas('organizations', { id: org.id })
  })

  test('refuse de supprimer une organisation qui a encore des talents', async ({
    client,
    assert,
    db,
  }) => {
    const superAdmin = await createSuperAdmin()
    const org = await createOrganization()
    await EmployeeFactory.merge({ organizationId: org.id, userId: null, advisorId: null }).create()

    const response = await client
      .delete(`${ORGS}/${org.id}`)
      .header('referer', ORGS)
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(303)
    response.assertHeader('location', ORGS)
    assert.equal(
      response.flashMessage('error'),
      'Impossible de supprimer une organisation qui compte encore des utilisateurs ou des talents.'
    )
    await db.assertHas('organizations', { id: org.id })
  })

  test('refuse de supprimer l’organisation plateforme', async ({ client, assert, db }) => {
    const org = await createPlatformOrganization()
    const superAdmin = await createSuperAdmin(org)

    const response = await client
      .delete(`${ORGS}/${org.id}`)
      .header('referer', ORGS)
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(303)
    response.assertHeader('location', ORGS)
    assert.equal(
      response.flashMessage('error'),
      'Vous ne pouvez pas supprimer l’organisation plateforme.'
    )
    await db.assertHas('organizations', { id: org.id })
  })

  test('une organisation inconnue renvoie un flash d’erreur', async ({ client, assert }) => {
    const superAdmin = await createSuperAdmin()

    const response = await client
      .delete(`${ORGS}/999999`)
      .header('referer', ORGS)
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertStatus(303)
    response.assertHeader('location', ORGS)
    assert.equal(response.flashMessage('error'), 'Organisation introuvable.')
  })

  test('un admin ne peut pas supprimer d’organisation (403)', async ({ client, db }) => {
    const admin = await createAdmin()
    const org = await createOrganization()

    const response = await client.delete(`${ORGS}/${org.id}`).loginAs(admin).redirects(0)

    response.assertStatus(403)
    await db.assertHas('organizations', { id: org.id })
  })
})
