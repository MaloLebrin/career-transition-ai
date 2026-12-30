import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import { TeamReassignTargetInvalidError } from '#exceptions/team_errors'
import { AdvisorAssignmentService, employeeAdvisor } from '#services/advisor_assignment_service'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createEmployeeFor,
  createOrganization,
  createPlatformOrganization,
} from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('AdvisorAssignmentService (#230)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const service = new AdvisorAssignmentService()

  async function cabinet() {
    const organization = await createOrganization()
    const admin = await createAdmin(organization)
    const advisor = await createAdvisor(organization)
    const colleague = await createAdvisor(organization)
    return { admin, advisor, colleague, employee: await createEmployeeFor(advisor) }
  }

  test('isCabinetAdmin : ni le conseiller, ni l’admin de la plateforme', async ({ assert }) => {
    const { admin, advisor } = await cabinet()

    assert.isTrue(await service.isCabinetAdmin(admin))
    assert.isFalse(await service.isCabinetAdmin(advisor))
    assert.isFalse(
      await service.isCabinetAdmin(await createAdmin(await createPlatformOrganization()))
    )
  })

  test('viewFor : conseiller et membres actifs pour l’admin, null pour les autres', async ({
    assert,
  }) => {
    const { admin, advisor, colleague, employee } = await cabinet()
    await colleague.merge({ disabledAt: DateTime.now() }).save()

    const view = await service.viewFor(admin, employee)
    assert.equal(view!.advisorId, advisor.id)
    assert.deepEqual(view!.advisor, { name: advisor.name!, active: true })
    assert.sameMembers(
      view!.members.map(({ id }) => id),
      [admin.id, advisor.id]
    )
    assert.isNull(await service.viewFor(advisor, employee))
  })

  test('employeeAdvisor : null sans conseiller, inactif si l’accès est retiré', async ({
    assert,
  }) => {
    const { advisor, employee } = await cabinet()
    await advisor.merge({ disabledAt: DateTime.now() }).save()
    await employee.load('advisor')
    assert.deepEqual(employeeAdvisor(employee), { name: advisor.name!, active: false })

    await employee.merge({ advisorId: null }).save()
    await employee.load('advisor')
    assert.isNull(employeeAdvisor(employee))
  })

  test('assign : confie la fiche à un membre actif du cabinet', async ({ assert }) => {
    const { admin, colleague, employee } = await cabinet()

    const target = await service.assign(admin, employee.id, colleague.id)

    await employee.refresh()
    assert.equal(target.id, colleague.id)
    assert.equal(employee.advisorId, colleague.id)
  })

  test('assign : cible inactive ou d’un autre cabinet refusée, fiche inchangée', async ({
    assert,
  }) => {
    const { admin, advisor, colleague, employee } = await cabinet()
    await colleague.merge({ disabledAt: DateTime.now() }).save()

    for (const target of [colleague, await createAdvisor()]) {
      await assert.rejects(
        () => service.assign(admin, employee.id, target.id),
        TeamReassignTargetInvalidError as never
      )
    }
    await employee.refresh()
    assert.equal(employee.advisorId, advisor.id)
  })

  test('assign : fiche d’un autre cabinet, conseiller ou admin plateforme → introuvable', async ({
    assert,
  }) => {
    const { admin, advisor, colleague, employee } = await cabinet()
    const other = await cabinet()
    const platformAdmin = await createAdmin(await createPlatformOrganization())
    const b2c = await createB2cCandidate()

    const attempts = [
      () => service.assign(admin, other.employee.id, advisor.id),
      () => service.assign(advisor, employee.id, colleague.id),
      () => service.assign(platformAdmin, b2c.employee.id, platformAdmin.id),
    ]
    for (const attempt of attempts) {
      const error = await attempt().catch((e) => e)
      assert.instanceOf(error, EmployeeNotFoundError)
    }
  })
})
