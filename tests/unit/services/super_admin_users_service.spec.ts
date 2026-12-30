import { EmployeeArchivedError } from '#exceptions/employee_errors'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { SuperAdminUsersService } from '#services/super_admin_users_service'
import Organization from '#models/organization'
import User from '#models/user'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import EmailAlreadyUsedException from '#exceptions/email_already_used_exception'
import DomainException from '#exceptions/domain_exception'
import { DateTime } from 'luxon'
import {
  SuperAdminRoleLockedError,
  SuperAdminUserHasDataError,
  SuperAdminUserLockedError,
  SuperAdminUserNotFoundError,
} from '#exceptions/super_admin_user_errors'
import { AdvisorLicenseLimitReachedError, TeamMemberLockedError } from '#exceptions/team_errors'
import { EmployeeFactory } from '#database/factories/employee_factory'
import { MAX_LICENSES_ADVISORS } from '#shared/constants/organisation'
import { LIST_PAGE_SIZE } from '#shared/constants/pagination'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
  createUser,
} from '#tests/support/actors'

test.group('SuperAdminUsersService.createUserWithInvite', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('creates user, token and sends mail', async ({ assert }) => {
    const calls: unknown[] = []
    const platformOrg = await Organization.create({
      name: 'Platform',
      slug: `platform-${Date.now()}`,
    })
    const clientOrg = await Organization.create({
      name: 'Client',
      slug: `client-${Date.now()}`,
    })

    const service = new SuperAdminUsersService({
      sendSetPasswordLink: async (payload: unknown) => {
        calls.push(payload)
      },
    } as any)

    const user = await service.createUserWithInvite({
      organizationId: clientOrg.id,
      name: 'Alice',
      email: 'alice@client.test',
      role: 'advisor',
      platformOrganizationId: platformOrg.id,
    })

    assert.equal(user.organizationId, clientOrg.id)
    assert.equal(user.role, 'advisor')
    await user.refresh()
    assert.isNull(user.onboardingCompletedAt)

    const tokens = await OnboardingToken.query().where('userId', user.id)
    assert.lengthOf(tokens, 1)
    assert.isNull(tokens[0].usedAt)

    assert.equal(calls.length, 1)
  })

  test('throws when email exists in organization', async ({ assert }) => {
    const platformOrg = await Organization.create({
      name: 'Platform 2',
      slug: `platform-2-${Date.now()}`,
    })
    const clientOrg = await Organization.create({
      name: 'Client 2',
      slug: `client-2-${Date.now()}`,
    })

    await User.create({
      organizationId: clientOrg.id,
      email: 'dup@client.test',
      name: 'Existing',
      password: 'x',
      role: 'advisor',
    })

    const service = new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)

    await assert.rejects(
      () =>
        service.createUserWithInvite({
          organizationId: clientOrg.id,
          name: 'Bob',
          email: 'dup@client.test',
          role: 'admin',
          platformOrganizationId: platformOrg.id,
        }),
      EmailAlreadyUsedException
    )
  })

  test('refuse une adresse portée par un compte d’une autre organisation, autre casse (#169)', async ({
    assert,
  }) => {
    const platformOrg = await createPlatformOrganization()
    const existing = await createAdvisor()
    const clientOrg = await createOrganization()
    const service = new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)

    await assert.rejects(
      () =>
        service.createUserWithInvite({
          organizationId: clientOrg.id,
          name: 'Bob',
          email: existing.email.toUpperCase(),
          role: 'admin',
          platformOrganizationId: platformOrg.id,
        }),
      EmailAlreadyUsedException
    )
    assert.lengthOf(await User.query().where('organizationId', clientOrg.id), 0)
  })

  test('throws when targeting platform organization', async ({ assert }) => {
    const platformOrg = await Organization.create({
      name: 'Platform 3',
      slug: `platform-3-${Date.now()}`,
    })

    const service = new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)

    await assert.rejects(
      () =>
        service.createUserWithInvite({
          organizationId: platformOrg.id,
          name: 'Eve',
          email: 'eve@test.com',
          role: 'employee',
          platformOrganizationId: platformOrg.id,
        }),
      DomainException
    )
  })
})

test.group('SuperAdminUsersService.resendOnboardingInvitation', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('creates new token and sends mail when not onboarded', async ({ assert }) => {
    const calls: unknown[] = []
    const org = await Organization.create({ name: 'O', slug: `o-${Date.now()}` })
    const user = await User.create({
      organizationId: org.id,
      email: `u-${Date.now()}@t.c`,
      name: 'U',
      password: 'hashed',
      role: 'advisor',
    })

    const service = new SuperAdminUsersService({
      sendSetPasswordLink: async (p: unknown) => calls.push(p),
    } as any)

    await service.resendOnboardingInvitation(user)

    const tokens = await OnboardingToken.query().where('userId', user.id)
    assert.lengthOf(tokens, 1)
    assert.equal(calls.length, 1)
  })

  test('throws when user already completed onboarding', async ({ assert }) => {
    const org = await Organization.create({ name: 'O2', slug: `o2-${Date.now()}` })
    const user = await User.create({
      organizationId: org.id,
      email: `u2-${Date.now()}@t.c`,
      name: 'U2',
      password: 'hashed',
      role: 'advisor',
      onboardingCompletedAt: DateTime.now(),
    })

    const service = new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)

    await assert.rejects(() => service.resendOnboardingInvitation(user), DomainException)
  })

  test('deletes unused tokens before creating a new one', async ({ assert }) => {
    const org = await Organization.create({ name: 'O3', slug: `o3-${Date.now()}` })
    const user = await User.create({
      organizationId: org.id,
      email: `u3-${Date.now()}@t.c`,
      name: 'U3',
      password: 'hashed',
      role: 'employee',
    })

    await OnboardingToken.create({
      userId: user.id,
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
      token: 'old-unused',
      expiresAt: DateTime.now().plus({ days: 1 }),
      usedAt: null,
    })

    const service = new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)
    await service.resendOnboardingInvitation(user)

    const tokens = await OnboardingToken.query().where('userId', user.id)
    assert.lengthOf(tokens, 1)
    assert.notEqual(tokens[0].token, 'old-unused')
  })
})

test.group('SuperAdminUsersService.hasCompletedOnboarding', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('returns true when onboarding_completed_at is set', async ({ assert }) => {
    const org = await Organization.create({ name: 'O4', slug: `o4-${Date.now()}` })
    const user = await User.create({
      organizationId: org.id,
      email: `u4-${Date.now()}@t.c`,
      name: 'U4',
      password: 'h',
      role: 'advisor',
      onboardingCompletedAt: DateTime.now(),
    })

    assert.isTrue(await SuperAdminUsersService.hasCompletedOnboarding(user.id))
  })

  test('returns false when onboarding_completed_at is null', async ({ assert }) => {
    const org = await Organization.create({ name: 'O5', slug: `o5-${Date.now()}` })
    const user = await User.create({
      organizationId: org.id,
      email: `u5-${Date.now()}@t.c`,
      name: 'U5',
      password: 'h',
      role: 'advisor',
      onboardingCompletedAt: null,
    })
    assert.isFalse(await SuperAdminUsersService.hasCompletedOnboarding(user.id))
  })
})

test.group('SuperAdminUsersService.updateRole', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const service = new SuperAdminUsersService({} as any)

  test('change le rôle d’un utilisateur d’une organisation cliente', async ({ assert }) => {
    const actor = await createSuperAdmin()
    const target = await createAdvisor()

    const updated = await service.updateRole(actor, target.id, USERS_ROLES.ADMIN)

    assert.equal(updated.id, target.id)
    await target.refresh()
    assert.equal(target.role, USERS_ROLES.ADMIN)
  })

  /** Régression #66 : le super admin pouvait modifier son propre rôle. */
  test('son propre compte : introuvable, hors périmètre', async ({ assert }) => {
    const actor = await createSuperAdmin()

    await assert.rejects(
      () => service.updateRole(actor, actor.id, USERS_ROLES.ADMIN),
      SuperAdminUserNotFoundError as any
    )
    await actor.refresh()
    assert.equal(actor.role, USERS_ROLES.SUPER_ADMIN)
  })

  test('compte de l’organisation plateforme ou inexistant : 404', async ({ assert }) => {
    const platform = await createPlatformOrganization()
    const actor = await createSuperAdmin(platform)
    const colleague = await createAdvisor(platform)

    for (const id of [colleague.id, 999_999]) {
      await assert.rejects(
        () => service.updateRole(actor, id, USERS_ROLES.ADMIN),
        SuperAdminUserNotFoundError as any
      )
    }
    await colleague.refresh()
    assert.equal(colleague.role, USERS_ROLES.ADVISOR)
  })

  test('un autre super admin (organisation cliente) : rôle verrouillé', async ({ assert }) => {
    const actor = await createSuperAdmin()
    const other = await createSuperAdmin(await createOrganization())

    await assert.rejects(
      () => service.updateRole(actor, other.id, USERS_ROLES.ADMIN),
      SuperAdminRoleLockedError as any
    )
    await other.refresh()
    assert.equal(other.role, USERS_ROLES.SUPER_ADMIN)
  })

  /** Régression #215 : un candidat devenait conseiller et perdait son espace. */
  test('compte candidat, avec ou sans fiche : 422, rôle inchangé', async ({ assert }) => {
    const actor = await createSuperAdmin()
    const { user: withRecord } = await createCandidate()
    const withoutRecord = await createUser(USERS_ROLES.EMPLOYEE)

    for (const candidate of [withRecord, withoutRecord]) {
      const error = await service.updateRole(actor, candidate.id, USERS_ROLES.ADVISOR).then(
        () => null,
        (refusal: unknown) => refusal
      )
      assert.instanceOf(error, SuperAdminRoleLockedError)
      assert.equal((error as SuperAdminRoleLockedError).status, 422)
      await candidate.refresh()
      assert.equal(candidate.role, USERS_ROLES.EMPLOYEE)
    }
  })

  test('compte relié à une fiche candidat, quel que soit son rôle : rôle verrouillé (#215)', async ({
    assert,
  }) => {
    const actor = await createSuperAdmin()
    const { user } = await createCandidate()
    await user.merge({ role: USERS_ROLES.ADVISOR }).save()

    await assert.rejects(
      () => service.updateRole(actor, user.id, USERS_ROLES.ADMIN),
      SuperAdminRoleLockedError as any
    )
    await user.refresh()
    assert.equal(user.role, USERS_ROLES.ADVISOR)
  })

  test('un conseiller qui suit des candidats change toujours de rôle (#215)', async ({
    assert,
  }) => {
    const actor = await createSuperAdmin()
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    await createCandidate({ organization, advisor })

    await service.updateRole(actor, advisor.id, USERS_ROLES.ADMIN)
    await advisor.refresh()
    assert.equal(advisor.role, USERS_ROLES.ADMIN)
  })
})

test.group('SuperAdminUsersService.createUserWithInvite — équipe interne (#105)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('allowPlatformOrganization lève l’interdiction pour l’organisation plateforme', async ({
    assert,
  }) => {
    const platform = await createPlatformOrganization()
    const service = new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)
    const input = {
      organizationId: platform.id,
      name: 'Interne',
      email: 'interne@plateforme.test',
      role: USERS_ROLES.ADVISOR,
      platformOrganizationId: platform.id,
    } as const

    await assert.rejects(() => service.createUserWithInvite(input), DomainException)
    const user = await service.createUserWithInvite({ ...input, allowPlatformOrganization: true })
    assert.equal(user.organizationId, platform.id)
  })
})

test.group('SuperAdminUsersService.list (#75)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const service = new SuperAdminUsersService({} as any)
  const params = { page: 1, search: '', role: null }

  test('exclut les comptes de la plateforme et expose le cabinet', async ({ assert }) => {
    const platform = await createPlatformOrganization()
    const superAdmin = await createSuperAdmin()
    const org = await createOrganization()
    const advisor = await createAdvisor(org)

    const { items } = await service.list(platform.id, params)

    const ids = items.map((u) => u.id)
    assert.include(ids, advisor.id)
    assert.notInclude(ids, superAdmin.id)
    const item = items.find((u) => u.id === advisor.id)!
    assert.deepEqual(item.organization, { id: org.id, name: org.name })
    assert.equal(item.onboardingCompleted, advisor.onboardingCompletedAt !== null)
  })

  test('recherche par nom, e-mail ou nom du cabinet, et filtre de rôle', async ({ assert }) => {
    const platform = await createPlatformOrganization()
    const org = await Organization.create({ name: 'Cabinet Horizon', slug: 'horizon' })
    const other = await Organization.create({ name: 'Autre', slug: 'autre' })
    const alice = await User.create({
      organizationId: org.id,
      email: 'alice@a.test',
      name: 'Alice',
      password: 'secret-password',
      role: USERS_ROLES.ADVISOR,
    })
    const bob = await User.create({
      organizationId: other.id,
      email: 'bob@b.test',
      name: 'Bob',
      password: 'secret-password',
      role: USERS_ROLES.ADMIN,
    })

    const ids = async (extra: object) => {
      const page = await service.list(platform.id, { ...params, ...extra })
      return page.items.map((u) => u.id)
    }

    assert.deepEqual(await ids({ search: 'ALI' }), [alice.id])
    assert.deepEqual(await ids({ search: 'b.test' }), [bob.id])
    assert.deepEqual(await ids({ search: 'horizon' }), [alice.id])
    assert.include(await ids({ role: USERS_ROLES.ADMIN }), bob.id)
    assert.notInclude(await ids({ role: USERS_ROLES.ADMIN }), alice.id)
    assert.deepEqual(await ids({ search: 'ali', role: USERS_ROLES.ADMIN }), [])
    assert.deepEqual(await ids({ search: '%' }), [])
  })

  test('pagine à LIST_PAGE_SIZE par page', async ({ assert }) => {
    const platform = await createPlatformOrganization()
    const org = await createOrganization()
    const baseline = await service.list(platform.id, params)
    const before = baseline.pagination.total
    // Insertion directe : 26 `User.create` hacheraient 26 mots de passe (scrypt) et ralentiraient la suite.
    const now = new Date()
    await db.table('users').multiInsert(
      Array.from({ length: LIST_PAGE_SIZE + 1 }, (_, i) => ({
        organization_id: org.id,
        email: `user-${i}@list.test`,
        name: `User ${String(i).padStart(3, '0')}`,
        password: 'not-a-real-hash',
        role: USERS_ROLES.ADVISOR,
        created_at: now,
        updated_at: now,
      }))
    )

    const first = await service.list(platform.id, params)
    const second = await service.list(platform.id, { ...params, page: 2 })

    const total = before + LIST_PAGE_SIZE + 1
    assert.lengthOf(first.items, LIST_PAGE_SIZE)
    assert.lengthOf(second.items, Math.min(LIST_PAGE_SIZE, total - LIST_PAGE_SIZE))
    assert.equal(second.pagination.total, total)
  })
})

test.group('SuperAdminUsersService.update / setDisabled / destroy (#73)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const service = new SuperAdminUsersService({} as any)

  async function setup() {
    await createPlatformOrganization()
    const actor = await createSuperAdmin()
    const org = await createOrganization()
    const target = await createAdvisor(org)
    return { actor, org, target }
  }

  test('update : change nom et e-mail, et invalide la vérification de l’adresse', async ({
    assert,
  }) => {
    const { target } = await setup()
    target.emailVerifiedAt = DateTime.now()
    await target.save()

    await service.update(target.id, { name: ' Nouveau nom ', email: 'nouveau@mail.test' })
    await target.refresh()

    assert.equal(target.name, 'Nouveau nom')
    assert.equal(target.email, 'nouveau@mail.test')
    assert.isNull(target.emailVerifiedAt)
  })

  test('update : même e-mail (casse près) garde la vérification ; e-mail pris → erreur', async ({
    assert,
  }) => {
    const { target, org } = await setup()
    const other = await createAdvisor(org)
    target.emailVerifiedAt = DateTime.now()
    await target.save()

    await service.update(target.id, { name: 'X', email: target.email.toUpperCase() })
    await target.refresh()
    assert.isNotNull(target.emailVerifiedAt)

    await assert.rejects(
      () => service.update(target.id, { name: 'X', email: other.email.toUpperCase() }),
      EmailAlreadyUsedException
    )
  })

  test('update : compte de la plateforme ou inconnu → 404', async ({ assert }) => {
    const { actor } = await setup()

    await assert.rejects(
      () => service.update(actor.id, { name: 'X', email: 'x@mail.test' }),
      SuperAdminUserNotFoundError
    )
    await assert.rejects(
      () => service.update(999999, { name: 'X', email: 'x@mail.test' }),
      SuperAdminUserNotFoundError
    )
  })

  test('setDisabled : désactive puis réactive ; soi-même et super admin verrouillés', async ({
    assert,
  }) => {
    const { actor, org, target } = await setup()

    await service.setDisabled(actor, target.id, true)
    await target.refresh()
    assert.isNotNull(target.disabledAt)

    await service.setDisabled(actor, target.id, false)
    await target.refresh()
    assert.isNull(target.disabledAt)

    await assert.rejects(
      () => service.setDisabled(target, target.id, true),
      SuperAdminUserLockedError
    )
    const otherSuper = await createSuperAdmin(org)
    await assert.rejects(
      () => service.setDisabled(actor, otherSuper.id, true),
      SuperAdminUserLockedError
    )
  })

  test('setDisabledForContactSender : compte client ou particulier, par adresse sans casse', async ({
    assert,
  }) => {
    const { actor, target } = await setup()
    const { user: particulier } = await createB2cCandidate()

    await service.setDisabledForContactSender(actor, ` ${target.email.toUpperCase()} `, true)
    await service.setDisabledForContactSender(actor, particulier.email, true)
    await Promise.all([target.refresh(), particulier.refresh()])
    assert.isNotNull(target.disabledAt)
    assert.isNotNull(particulier.disabledAt)

    await service.setDisabledForContactSender(actor, particulier.email, false)
    await particulier.refresh()
    assert.isNull(particulier.disabledAt)
  })

  test('setDisabledForContactSender : équipe plateforme et adresse inconnue → 404 ; soi-même et super admin verrouillés', async ({
    assert,
  }) => {
    const { actor, org } = await setup()
    const expert = await createInHouseExpert()
    const otherSuper = await createSuperAdmin(org)

    await assert.rejects(
      () => service.setDisabledForContactSender(actor, expert.email, true),
      SuperAdminUserNotFoundError
    )
    await assert.rejects(
      () => service.setDisabledForContactSender(actor, 'personne@exemple.test', true),
      SuperAdminUserNotFoundError
    )
    await assert.rejects(
      () => service.setDisabledForContactSender(actor, otherSuper.email, true),
      SuperAdminUserLockedError
    )
    await expert.refresh()
    assert.isNull(expert.disabledAt)
  })

  test('destroy : supprime un compte sans données, avec ses jetons', async ({ assert }) => {
    const { actor, target } = await setup()
    await OnboardingToken.createForUser(target.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })

    await service.destroy(actor, target.id)

    assert.isNull(await User.find(target.id))
    const tokens = await OnboardingToken.query().where('userId', target.id)
    assert.lengthOf(tokens, 0)
  })

  test('destroy : refuse un compte relié à des données (conseiller d’un candidat, notes)', async ({
    assert,
  }) => {
    const { actor, org, target } = await setup()
    await EmployeeFactory.merge({ organizationId: org.id, advisorId: target.id }).create()

    await assert.rejects(() => service.destroy(actor, target.id), SuperAdminUserHasDataError)
    assert.isNotNull(await User.find(target.id))
  })

  test('destroy : refuse soi-même et un super admin', async ({ assert }) => {
    const { actor, org } = await setup()
    const otherSuper = await createSuperAdmin(org)

    await assert.rejects(() => service.destroy(actor, actor.id), SuperAdminUserNotFoundError)
    await assert.rejects(() => service.destroy(actor, otherSuper.id), SuperAdminUserLockedError)
  })
})

test.group('SuperAdminUsersService.resendOnboardingInvitationById (#181)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('renvoie l’invitation d’un compte client et rend l’utilisateur', async ({ assert }) => {
    await createPlatformOrganization()
    const user = await createAdvisor()
    user.onboardingCompletedAt = null
    await user.save()
    const calls: unknown[] = []
    const service = new SuperAdminUsersService({
      sendSetPasswordLink: async (p: unknown) => calls.push(p),
    } as any)

    const resent = await service.resendOnboardingInvitationById(user.id)

    assert.equal(resent.id, user.id)
    assert.lengthOf(calls, 1)
    assert.lengthOf(await OnboardingToken.query().where('userId', user.id), 1)
  })

  test('compte de la plateforme ou inconnu → SuperAdminUserNotFoundError', async ({ assert }) => {
    const superAdmin = await createSuperAdmin()
    const service = new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)

    await assert.rejects(
      () => service.resendOnboardingInvitationById(superAdmin.id),
      SuperAdminUserNotFoundError
    )
    await assert.rejects(
      () => service.resendOnboardingInvitationById(999999),
      SuperAdminUserNotFoundError
    )
  })
})

test.group('SuperAdminUsersService — licences et dernier admin du cabinet (#214)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const sent: unknown[] = []
  group.each.setup(() => {
    sent.length = 0
  })
  const service = new SuperAdminUsersService({
    sendSetPasswordLink: async (payload: unknown) => {
      sent.push(payload)
    },
  } as any)

  /** Cabinet dont toutes les licences conseiller sont prises : un admin, le reste en conseillers. */
  async function fullCabinet() {
    const platform = await createPlatformOrganization()
    const actor = await createSuperAdmin()
    const org = await createOrganization()
    const admin = await createAdmin(org)
    for (let i = 2; i < MAX_LICENSES_ADVISORS; i++) await createAdvisor(org)
    const advisor = await createAdvisor(org)
    return { platform, actor, org, admin, advisor }
  }

  test('createUserWithInvite : au plafond, ni compte ni e-mail ; un expert reste possible', async ({
    assert,
  }) => {
    const { platform, org } = await fullCabinet()
    const input = (role: 'admin' | 'advisor' | 'expert') => ({
      organizationId: org.id,
      name: 'En trop',
      email: `${role}@en-trop.test`,
      role,
      platformOrganizationId: platform.id,
    })

    for (const role of [USERS_ROLES.ADMIN, USERS_ROLES.ADVISOR] as const) {
      await assert.rejects(
        () => service.createUserWithInvite(input(role)),
        AdvisorLicenseLimitReachedError
      )
      assert.isNull(await User.findBy('email', `${role}@en-trop.test`))
    }
    assert.lengthOf(sent, 0)

    const expert = await service.createUserWithInvite(input(USERS_ROLES.EXPERT))
    assert.equal(expert.role, USERS_ROLES.EXPERT)
    assert.lengthOf(sent, 1)
  })

  test('createUserWithInvite : l’équipe de la plateforme n’a pas de plafond', async ({
    assert,
  }) => {
    const platform = await createPlatformOrganization()
    for (let i = 0; i < MAX_LICENSES_ADVISORS; i++) await createAdvisor(platform)

    const member = await service.createUserWithInvite({
      organizationId: platform.id,
      name: 'Interne',
      email: 'interne-de-plus@plateforme.test',
      role: USERS_ROLES.ADVISOR,
      platformOrganizationId: platform.id,
      allowPlatformOrganization: true,
    })
    assert.equal(member.organizationId, platform.id)
  })

  test('updateRole : au plafond, un expert ne prend pas de licence ; conseiller → admin reste possible', async ({
    assert,
  }) => {
    const { actor, org, advisor } = await fullCabinet()
    const expert = await createUser(USERS_ROLES.EXPERT, org)

    await assert.rejects(
      () => service.updateRole(actor, expert.id, USERS_ROLES.ADVISOR),
      AdvisorLicenseLimitReachedError
    )
    await expert.refresh()
    assert.equal(expert.role, USERS_ROLES.EXPERT)

    await service.updateRole(actor, advisor.id, USERS_ROLES.ADMIN)
    await advisor.refresh()
    assert.equal(advisor.role, USERS_ROLES.ADMIN)
  })

  test('setDisabled : réactiver au plafond est refusé, y compris depuis une demande de contact', async ({
    assert,
  }) => {
    const { actor, org, advisor } = await fullCabinet()
    const off = await createAdvisor(org)
    await off.merge({ disabledAt: DateTime.now() }).save()

    await assert.rejects(
      () => service.setDisabled(actor, off.id, false),
      AdvisorLicenseLimitReachedError
    )
    await assert.rejects(
      () => service.setDisabledForContactSender(actor, off.email, false),
      AdvisorLicenseLimitReachedError
    )
    await off.refresh()
    assert.isNotNull(off.disabledAt)

    // Déjà actif : rien à prendre, pas de faux refus.
    await service.setDisabled(actor, advisor.id, false)
  })

  test('dernier admin actif : ni rétrogradé, ni désactivé, ni supprimé', async ({ assert }) => {
    const { actor, admin, advisor } = await fullCabinet()

    const attempts = [
      () => service.updateRole(actor, admin.id, USERS_ROLES.ADVISOR),
      () => service.setDisabled(actor, admin.id, true),
      () => service.setDisabledForContactSender(actor, admin.email, true),
      () => service.destroy(actor, admin.id),
    ]
    for (const attempt of attempts) await assert.rejects(attempt, TeamMemberLockedError)
    await admin.refresh()
    assert.equal(admin.role, USERS_ROLES.ADMIN)
    assert.isNull(admin.disabledAt)

    // Un autre admin nommé, la même action passe.
    await service.updateRole(actor, advisor.id, USERS_ROLES.ADMIN)
    await service.setDisabled(actor, admin.id, true)
    await admin.refresh()
    assert.isNotNull(admin.disabledAt)
    // Désactivé, il n'est plus « dernier admin actif » : il peut être supprimé.
    await service.destroy(actor, admin.id)
    assert.isNull(await User.find(admin.id))
  })

  test('un admin désactivé ne compte pas comme administrateur restant', async ({ assert }) => {
    const { actor, org, admin } = await fullCabinet()
    const off = await createAdmin(org)
    await off.merge({ disabledAt: DateTime.now() }).save()

    await assert.rejects(() => service.setDisabled(actor, admin.id, true), TeamMemberLockedError)
  })

  test('seul compte du cabinet : désactivation et suppression permises, pas la rétrogradation', async ({
    assert,
  }) => {
    await createPlatformOrganization()
    const actor = await createSuperAdmin()
    const admin = await createAdmin(await createOrganization())

    await assert.rejects(
      () => service.updateRole(actor, admin.id, USERS_ROLES.ADVISOR),
      TeamMemberLockedError
    )
    await service.setDisabled(actor, admin.id, true)
    await admin.refresh()
    assert.isNotNull(admin.disabledAt)
    await service.setDisabled(actor, admin.id, false)

    await service.destroy(actor, admin.id)
    assert.isNull(await User.find(admin.id))
  })

  test('le compte d’un candidat suffit à protéger le dernier admin', async ({ assert }) => {
    await createPlatformOrganization()
    const actor = await createSuperAdmin()
    const organization = await createOrganization()
    const admin = await createAdmin(organization)
    await createCandidate({ organization })

    await assert.rejects(() => service.setDisabled(actor, admin.id, true), TeamMemberLockedError)
    await assert.rejects(() => service.destroy(actor, admin.id), TeamMemberLockedError)
  })
})

test.group(
  'SuperAdminUsersService.resendOnboardingInvitation — candidat archivé (#213)',
  (group) => {
    group.each.setup(() => testUtils.db().withGlobalTransaction())

    test('refusé, l’invitation en cours est conservée', async ({ assert }) => {
      const mails: unknown[] = []
      const service = new SuperAdminUsersService({
        sendSetPasswordLink: async (mail: unknown) => void mails.push(mail),
      } as any)
      const { user, employee } = await createCandidate({ onboarded: false })
      await user.merge({ onboardingCompletedAt: null }).save()
      await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
      const token = await OnboardingToken.createForUser(user.id, {
        purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
      })

      await assert.rejects(() => service.resendOnboardingInvitation(user), EmployeeArchivedError)

      assert.lengthOf(mails, 0)
      assert.isNotNull(await OnboardingToken.find(token.id))
    })
  }
)
