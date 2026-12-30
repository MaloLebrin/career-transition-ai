import { EmployeeFactory } from '#database/factories/employee_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import Organization from '#models/organization'
import { AdvisorHomeService } from '#services/advisor_home_service'
import { EmployeesService } from '#services/employees_service'
import { ADVISOR_HOME_LIMITS } from '#shared/constants/advisor_home'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
} from '#tests/support/actors'
import { countQueries } from '#tests/utils/query_counter'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const service = new AdvisorHomeService()

test.group('AdvisorHomeService.home (#176)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('indicateurs, progression et prochain rendez-vous calculés en SQL', async ({ assert }) => {
    const advisor = await createAdvisor()
    const alice = await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
      name: 'Alice',
      status: EMPLOYEES_STATUS.ACTIVE,
      onboarded: true,
    }).create()
    await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
      name: 'Bruno',
      status: EMPLOYEES_STATUS.ONBOARDING,
      onboarded: false,
    }).create()
    const now = DateTime.now()
    const later = await SupportPlanStepFactory.merge({
      employeeId: alice.id,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      scheduledAt: now.plus({ days: 9 }),
      completed: false,
      title: 'Plus tard',
    }).create()
    const next = await SupportPlanStepFactory.merge({
      employeeId: alice.id,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      scheduledAt: now.plus({ days: 2 }),
      completed: false,
      title: 'Bientôt',
    }).create()
    await SupportPlanStepFactory.apply('completed')
      .merge({
        employeeId: alice.id,
        status: APPOINTMENTS_STATUSES.COMPLETED,
        scheduledAt: now.minus({ days: 1 }),
      })
      .create()
    // Rendez-vous passé resté « scheduled » : ni prochain RDV ni compteur.
    await SupportPlanStepFactory.merge({
      employeeId: alice.id,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      scheduledAt: now.minus({ days: 3 }),
      completed: false,
    }).create()

    const home = await service.home(advisor)

    assert.deepEqual(home.stats, {
      totalActive: 1,
      pendingOnboarding: 1,
      upcomingCount: 2,
      completedStepsThisMonth: 1,
    })
    assert.equal(home.accompanimentsTotal, 2)
    assert.deepEqual(
      home.accompaniments.map((a) => a.name),
      ['Alice', 'Bruno']
    )
    assert.include(home.accompaniments[0], {
      completedSteps: 1,
      totalSteps: 4,
      progressPercent: 25,
    })
    assert.deepEqual(home.accompaniments[0].nextAppointment, {
      stepId: next.id,
      title: 'Bientôt',
      scheduledAt: next.scheduledAt!.toISO()!,
    })
    assert.isNull(home.accompaniments[1].nextAppointment)
    assert.deepEqual(
      home.upcomingAppointments.map((a) => a.stepId),
      [next.id, later.id]
    )
    assert.equal(home.upcomingAppointments[0].employeeName, 'Alice')
  })

  test('étapes du mois : date de validation, mois civil à l’heure de Paris (#220)', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const employee = await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
    }).create()
    await SupportPlanStepFactory.merge(
      [
        '2026-11-30T22:59:59Z', // 30 novembre, 23 h 59 à Paris
        '2026-11-30T23:00:00Z', // 1er décembre, 0 h à Paris, encore novembre en UTC
        '2026-12-15T10:00:00Z',
      ].map((date) => ({
        employeeId: employee.id,
        completed: true,
        completedAt: DateTime.fromISO(date),
      }))
    ).createMany(3)
    // Pas validée : jamais comptée.
    await SupportPlanStepFactory.merge({ employeeId: employee.id }).create()

    const count = async (now: string) => {
      const { stats } = await service.home(advisor, DateTime.fromISO(now))
      return stats.completedStepsThisMonth
    }

    assert.equal(await count('2026-12-20T10:00:00Z'), 2)
    // 0 h 30 à Paris le 1er décembre : déjà le nouveau mois.
    assert.equal(await count('2026-11-30T23:30:00Z'), 2)
  })

  test('accompagnements et rendez-vous bornés, total exact', async ({ assert }) => {
    const advisor = await createAdvisor()
    const count = ADVISOR_HOME_LIMITS.ACCOMPANIMENTS + 3
    const employees = await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
    }).createMany(count)
    await Promise.all(
      employees.map((employee, index) =>
        SupportPlanStepFactory.merge({
          employeeId: employee.id,
          status: APPOINTMENTS_STATUSES.SCHEDULED,
          scheduledAt: DateTime.now().plus({ days: index + 1 }),
          completed: false,
        }).create()
      )
    )

    const home = await service.home(advisor)

    assert.lengthOf(home.accompaniments, ADVISOR_HOME_LIMITS.ACCOMPANIMENTS)
    assert.equal(home.accompanimentsTotal, count)
    assert.lengthOf(home.upcomingAppointments, ADVISOR_HOME_LIMITS.UPCOMING_APPOINTMENTS)
    assert.equal(home.stats.upcomingCount, count)
  })

  test('nombre de requêtes constant, quel que soit le nombre de candidats', async ({ assert }) => {
    const advisor = await createAdvisor()
    const few = await countQueries(() => service.home(advisor))

    const employees = await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
    }).createMany(20)
    await Promise.all(
      employees.map((employee) =>
        SupportPlanStepFactory.merge({ employeeId: employee.id }).createMany(3)
      )
    )
    const many = await countQueries(() => service.home(advisor))

    assert.equal(few, 4)
    assert.equal(many, few)
  })

  test('les fiches supprimées et celles d’un autre conseiller sont exclues', async ({ assert }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor(await Organization.findOrFail(advisor.organizationId))
    await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
      name: 'Gardée',
    }).create()
    await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
      name: 'Supprimée',
      deletedAt: DateTime.now(),
    }).create()
    await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: other.id,
      name: 'Autre',
    }).create()

    const home = await service.home(advisor)

    assert.deepEqual(
      home.accompaniments.map((a) => a.name),
      ['Gardée']
    )
    assert.equal(home.accompanimentsTotal, 1)
  })

  test('admin : toute son organisation, jamais une autre', async ({ assert }) => {
    const admin = await createAdmin()
    await EmployeeFactory.merge({ organizationId: admin.organizationId, advisorId: null }).create()
    const otherOrganization = await createOrganization()
    await EmployeeFactory.merge({ organizationId: otherOrganization.id }).create()

    const home = await service.home(admin)

    assert.equal(home.accompanimentsTotal, 1)
  })
})

test.group('AdvisorHomeService.sidebarFor (#176)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('conseiller : ses candidats, trois colonnes seulement, triés par nom', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor(await Organization.findOrFail(advisor.organizationId))
    await EmployeeFactory.merge([
      { organizationId: advisor.organizationId, advisorId: advisor.id, name: 'Zoé' },
      { organizationId: advisor.organizationId, advisorId: advisor.id, name: 'Alice' },
      {
        organizationId: advisor.organizationId,
        advisorId: advisor.id,
        name: 'Supprimée',
        deletedAt: DateTime.now(),
      },
      { organizationId: advisor.organizationId, advisorId: other.id, name: 'Autre' },
      {
        organizationId: advisor.organizationId,
        advisorId: advisor.id,
        name: 'Archivée',
        status: EMPLOYEES_STATUS.ARCHIVED,
      },
    ]).createMany(5)

    const sidebar = await service.sidebarFor(advisor)

    assert.equal(sidebar!.total, 2)
    assert.deepEqual(
      sidebar!.items.map((e) => e.name),
      ['Alice', 'Zoé']
    )
    for (const item of sidebar!.items) {
      assert.sameMembers(Object.keys(item), ['id', 'name', 'onboarded'])
    }
  })

  test('bornée à SIDEBAR_EMPLOYEES, en une seule requête, avec le total exact', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const count = ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES + 2
    await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
    }).createMany(count)

    let sidebar: Awaited<ReturnType<AdvisorHomeService['sidebarFor']>> = null
    const queries = await countQueries(async () => {
      sidebar = await service.sidebarFor(advisor)
    })

    assert.equal(queries, 1)
    assert.lengthOf(sidebar!.items, ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES)
    assert.equal(sidebar!.total, count)
  })

  test('même périmètre que la liste paginée : admin de la plateforme avec ses particuliers, expert avec ses assignés', async ({
    assert,
  }) => {
    const platformAdmin = await createAdmin(await createPlatformOrganization())
    const b2c = await createB2cCandidate()
    const staffed = await EmployeeFactory.merge({
      organizationId: platformAdmin.organizationId,
      advisorId: null,
    }).create()
    const adminSidebar = await service.sidebarFor(platformAdmin)
    const list = await new EmployeesService({} as never).listForTeam(platformAdmin, {
      page: 1,
      search: '',
      status: null,
    })
    assert.sameMembers(
      adminSidebar!.items.map((e) => e.id),
      [staffed.id, b2c.employee.id]
    )
    assert.equal(adminSidebar!.total, list.pagination.total)

    const expert = await createInHouseExpert()
    const mine = await createB2cCandidate({ expert })
    const expertSidebar = await service.sidebarFor(expert)
    assert.deepEqual(
      expertSidebar!.items.map((e) => e.id),
      [mine.employee.id]
    )
  })

  test('noms triés à la française (« Émilie » avant « Zoé »)', async ({ assert }) => {
    const advisor = await createAdvisor()
    await EmployeeFactory.merge(
      ['Zoé', 'Émilie', 'Bruno'].map((name) => ({
        organizationId: advisor.organizationId,
        advisorId: advisor.id,
        name,
        status: EMPLOYEES_STATUS.ACTIVE,
      }))
    ).createMany(3)

    const sidebar = await service.sidebarFor(advisor)
    const home = await service.home(advisor)

    assert.deepEqual(
      sidebar!.items.map((e) => e.name),
      ['Bruno', 'Émilie', 'Zoé']
    )
    assert.deepEqual(
      home.accompaniments.map((a) => a.name),
      ['Bruno', 'Émilie', 'Zoé']
    )
  })

  test('aucune liste ni requête pour un candidat ou un super admin', async ({ assert }) => {
    const { user } = await createCandidate()
    const superAdmin = await createSuperAdmin()

    const queries = await countQueries(async () => {
      assert.isNull(await service.sidebarFor(user))
      assert.isNull(await service.sidebarFor(superAdmin))
    })
    assert.equal(queries, 0)
  })

  test('liste vide : total 0', async ({ assert }) => {
    const advisor = await createAdvisor()
    assert.deepEqual(await service.sidebarFor(advisor), { items: [], total: 0 })
  })
})
