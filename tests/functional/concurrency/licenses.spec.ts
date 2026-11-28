import { EmployeeFactory } from '#database/factories/employee_factory'
import {
  AdvisorLicenseLimitReachedError,
  CandidateLicenseLimitReachedError,
  TeamMemberLockedError,
  TeamReassignTargetInvalidError,
} from '#exceptions/team_errors'
import Employee from '#models/employee'
import User from '#models/user'
import { AdvisorService } from '#services/advisor_service'
import { EmployeesService } from '#services/employees_service'
import { TeamMembersService } from '#services/team_members_service'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { MAX_LICENSES_ADVISORS, MAX_LICENSES_CANDIDATES } from '#shared/constants/organisation'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { createAdmin, createAdvisor, createOrganization } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { lockOrganization } from '#utils/organization_lock'
import db from '@adonisjs/lucid/services/db'
import { setTimeout as wait } from 'node:timers/promises'
import { test } from '@japa/runner'

/**
 * Courses sur les licences et le dernier admin (#173).
 *
 * Suite `functional` : pas de transaction globale, chaque appel prend sa propre
 * connexion du pool — le verrou `organizations … FOR UPDATE` bloque réellement
 * la seconde requête. Sous la transaction globale de la suite unit, les deux
 * appels partageraient une connexion et le test ne prouverait rien.
 */

/** Un appel réussi, l'autre refusé par l'erreur attendue. */
function assertOneWins(
  assert: { equal: (a: unknown, b: unknown, m?: string) => void; instanceOf: Function },
  results: PromiseSettledResult<unknown>[],
  errorClass: new (...args: any[]) => Error
) {
  const fulfilled = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
  assert.equal(fulfilled.length, 1, 'une seule réussite')
  assert.equal(rejected.length, 1, 'un seul refus')
  assert.instanceOf(rejected[0].reason, errorClass)
}

const noMail = { sendSetPasswordLink: async () => {} } as any

test.group('Concurrence — licences candidat (#173)', (group) => {
  group.each.setup(() => truncateDb())

  test('deux créations simultanées sur la dernière licence : une seule passe', async ({
    assert,
  }) => {
    const org = await createOrganization()
    await EmployeeFactory.merge({ organizationId: org.id }).createMany(MAX_LICENSES_CANDIDATES - 1)
    const service = new EmployeesService(noMail)
    const input = (n: number) => ({
      organizationId: org.id,
      advisorId: null,
      name: `Course ${n}`,
      email: `course-${n}@example.com`,
      currentRole: 'Dev',
    })

    const results = await Promise.allSettled([service.create(input(1)), service.create(input(2))])

    assertOneWins(assert, results, CandidateLicenseLimitReachedError)
    const total = await Employee.query()
      .where('organizationId', org.id)
      .whereNot('status', EMPLOYEES_STATUS.ARCHIVED)
    assert.lengthOf(total, MAX_LICENSES_CANDIDATES)
  })

  test('deux restaurations simultanées sur la dernière licence : une seule passe', async ({
    assert,
  }) => {
    const org = await createOrganization()
    await EmployeeFactory.merge({ organizationId: org.id }).createMany(MAX_LICENSES_CANDIDATES - 1)
    const [a, b] = await EmployeeFactory.merge({
      organizationId: org.id,
      status: EMPLOYEES_STATUS.ARCHIVED,
    }).createMany(2)
    const service = new EmployeesService(noMail)

    const results = await Promise.allSettled([service.restore(a), service.restore(b)])

    assertOneWins(assert, results, CandidateLicenseLimitReachedError)
    const active = await Employee.query()
      .where('organizationId', org.id)
      .whereNot('status', EMPLOYEES_STATUS.ARCHIVED)
    assert.lengthOf(active, MAX_LICENSES_CANDIDATES)
  })

  test('double clic sur « Restaurer » à la dernière licence : pas de faux refus', async ({
    assert,
  }) => {
    const org = await createOrganization()
    await EmployeeFactory.merge({ organizationId: org.id }).createMany(MAX_LICENSES_CANDIDATES - 1)
    const archived = await EmployeeFactory.merge({
      organizationId: org.id,
      status: EMPLOYEES_STATUS.ARCHIVED,
    }).create()
    const service = new EmployeesService(noMail)
    // Deux requêtes : chacune charge sa copie de la fiche (archivée).
    const [first, second] = [
      await Employee.findOrFail(archived.id),
      await Employee.findOrFail(archived.id),
    ]

    const results = await Promise.allSettled([service.restore(first), service.restore(second)])

    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'fulfilled']
    )
    await archived.refresh()
    assert.notEqual(archived.status, EMPLOYEES_STATUS.ARCHIVED)
  })
})

test.group('Concurrence — licences conseiller et dernier admin (#173)', (group) => {
  group.each.setup(() => truncateDb())

  test('réassignation qui croise la désactivation de la cible : refusée', async ({ assert }) => {
    const org = await createOrganization()
    const admin = await createAdmin(org)
    const from = await createAdvisor(org)
    const target = await createAdvisor(org)
    const employee = await EmployeeFactory.merge({
      organizationId: org.id,
      advisorId: from.id,
    }).create()
    const service = new TeamMembersService()

    // Désactivation de la cible en cours, sous le verrou du cabinet, pas encore validée.
    const trx = await db.transaction()
    await lockOrganization(trx, org.id)
    await User.query({ client: trx }).where('id', target.id).update({ disabledAt: new Date() })

    const reassign = service.reassignCandidates(admin, from.id, target.id)
    const settled = reassign.then(
      () => 'fulfilled',
      () => 'rejected'
    )
    await wait(150)
    await trx.commit()

    assert.equal(await settled, 'rejected')
    await assert.rejects(() => reassign, TeamReassignTargetInvalidError)
    await employee.refresh()
    assert.equal(employee.advisorId, from.id)
  })

  test('deux invitations simultanées sur la dernière licence : une seule passe', async ({
    assert,
  }) => {
    const org = await createOrganization()
    await createAdmin(org)
    for (let i = 1; i < MAX_LICENSES_ADVISORS - 1; i++) await createAdvisor(org)
    const service = new AdvisorService({ sendInviteAdvisorLink: async () => {} } as any)
    const invite = (n: number) =>
      service.inviteAdvisor({
        organizationId: org.id,
        name: `Invité ${n}`,
        email: `invite-${n}@example.com`,
        role: USERS_ROLES.ADVISOR,
      })

    const results = await Promise.allSettled([invite(1), invite(2)])

    assertOneWins(assert, results, AdvisorLicenseLimitReachedError)
    assert.equal(await new TeamMembersService().countAdvisorSeats(org.id), MAX_LICENSES_ADVISORS)
  })

  test('deux réactivations simultanées sur la dernière licence : une seule passe', async ({
    assert,
  }) => {
    const org = await createOrganization()
    const admin = await createAdmin(org)
    for (let i = 1; i < MAX_LICENSES_ADVISORS - 1; i++) await createAdvisor(org)
    const [a, b] = [await createAdvisor(org), await createAdvisor(org)]
    await User.query().whereIn('id', [a.id, b.id]).update({ disabledAt: new Date() })
    const service = new TeamMembersService()

    const results = await Promise.allSettled([
      service.setDisabled(admin, a.id, false),
      service.setDisabled(admin, b.id, false),
    ])

    assertOneWins(assert, results, AdvisorLicenseLimitReachedError)
    assert.equal(await service.countAdvisorSeats(org.id), MAX_LICENSES_ADVISORS)
  })

  test('deux admins qui se désactivent l’un l’autre en même temps : un admin reste', async ({
    assert,
  }) => {
    const org = await createOrganization()
    const first = await createAdmin(org)
    const second = await createAdmin(org)
    const service = new TeamMembersService()

    const results = await Promise.allSettled([
      service.setDisabled(first, second.id, true),
      service.setDisabled(second, first.id, true),
    ])

    assertOneWins(assert, results, TeamMemberLockedError)
    const activeAdmins = await User.query()
      .where('organizationId', org.id)
      .where('role', USERS_ROLES.ADMIN)
      .whereNull('disabledAt')
    assert.lengthOf(activeAdmins, 1)
  })

  test('deux admins rétrogradés l’un par l’autre en même temps : un admin reste', async ({
    assert,
  }) => {
    const org = await createOrganization()
    const first = await createAdmin(org)
    const second = await createAdmin(org)
    const service = new TeamMembersService()

    const results = await Promise.allSettled([
      service.changeRole(first, second.id, USERS_ROLES.ADVISOR),
      service.changeRole(second, first.id, USERS_ROLES.ADVISOR),
    ])

    assertOneWins(assert, results, TeamMemberLockedError)
    const admins = await User.query()
      .where('organizationId', org.id)
      .where('role', USERS_ROLES.ADMIN)
    assert.lengthOf(admins, 1)
  })
})
