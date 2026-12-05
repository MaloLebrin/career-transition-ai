import { EmployeeFactory } from '#database/factories/employee_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import Organization from '#models/organization'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import { countQueries } from '#tests/utils/query_counter'
import { ADVISOR_HOME_LIMITS } from '#shared/constants/advisor_home'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/**
 * Accueil du tableau de bord conseiller : GET /dashboard/conseiller
 */
type Accompaniment = {
  employeeId: number
  name: string
  completedSteps: number
  totalSteps: number
  progressPercent: number
  nextAppointment: { stepId: number } | null
}

test.group('Conseiller — accueil', (group) => {
  group.each.setup(() => truncateDb())

  test('calcule les indicateurs et les prochains RDV des candidats suivis', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    const active = await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
      name: 'Alice',
      status: 'active',
      onboarded: true,
    }).create()
    await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
      name: 'Bruno',
      status: 'on-hold',
      onboarded: false,
    }).create()

    const upcoming = await SupportPlanStepFactory.merge({
      employeeId: active.id,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      scheduledAt: DateTime.now().plus({ days: 3 }),
      completed: false,
    }).create()
    await SupportPlanStepFactory.merge({
      employeeId: active.id,
      status: APPOINTMENTS_STATUSES.COMPLETED,
      scheduledAt: DateTime.now().minus({ days: 1 }),
      completed: true,
    }).create()

    const response = await client.get('/dashboard/conseiller').loginAs(advisor).withInertia()

    const props = assertPage(assert, response, 'dashboard/conseiller/home/Home', [
      'stats',
      'accompaniments',
      'upcomingAppointments',
    ])
    assert.deepEqual(props.stats, {
      totalActive: 1,
      pendingOnboarding: 1,
      upcomingCount: 1,
      completedStepsThisMonth: 1,
    })

    const accompaniments = props.accompaniments as Accompaniment[]
    // Les candidats actifs d'abord, puis ordre alphabétique
    assert.deepEqual(
      accompaniments.map((a) => a.name),
      ['Alice', 'Bruno']
    )
    assert.include(accompaniments[0], { completedSteps: 1, totalSteps: 2, progressPercent: 50 })
    assert.equal(accompaniments[0].nextAppointment?.stepId, upcoming.id)
    assert.isNull(accompaniments[1].nextAppointment)

    const appointments = props.upcomingAppointments as Array<{ stepId: number }>
    assert.deepEqual(
      appointments.map((a) => a.stepId),
      [upcoming.id]
    )
  })

  test('un conseiller ne voit que ses candidats, un admin toute son organisation', async ({
    client,
    assert,
  }) => {
    const admin = await createAdmin()
    const org = await Organization.findOrFail(admin.organizationId)
    const advisor = await createAdvisor(org)
    await EmployeeFactory.merge({
      organizationId: org.id,
      advisorId: advisor.id,
      name: 'Suivi conseiller',
    }).create()
    await EmployeeFactory.merge({
      organizationId: org.id,
      advisorId: admin.id,
      name: 'Suivi admin',
    }).create()
    const otherOrg = await createOrganization()
    await EmployeeFactory.merge({
      organizationId: otherOrg.id,
      name: 'Autre cabinet',
    }).create()

    const asAdvisor = await client.get('/dashboard/conseiller').loginAs(advisor).withInertia()
    const advisorProps = assertPage(assert, asAdvisor, 'dashboard/conseiller/home/Home')
    assert.deepEqual(
      (advisorProps.accompaniments as Accompaniment[]).map((a) => a.name),
      ['Suivi conseiller']
    )

    const asAdmin = await client.get('/dashboard/conseiller').loginAs(admin).withInertia()
    const adminProps = assertPage(assert, asAdmin, 'dashboard/conseiller/home/Home')
    assert.sameMembers(
      (adminProps.accompaniments as Accompaniment[]).map((a) => a.name),
      ['Suivi conseiller', 'Suivi admin']
    )
  })

  test('un candidat est refusé (403)', async ({ client }) => {
    const { user } = await createCandidate()

    const response = await client.get('/dashboard/conseiller').loginAs(user).redirects(0)

    response.assertStatus(403)
  })
})

test.group('Conseiller — accueil : expert interne (#105)', (group) => {
  group.each.setup(() => truncateDb())

  test('l’expert interne voit le particulier qui lui est assigné, pas les autres B2C', async ({
    client,
    assert,
  }) => {
    const expert = await createInHouseExpert()
    const mine = await createB2cCandidate({ paid: true, expert })
    await createB2cCandidate({ paid: true })

    const response = await client.get('/dashboard/conseiller').loginAs(expert).withInertia()

    const props = assertPage(assert, response, 'dashboard/conseiller/home/Home')
    const accompaniments = props.accompaniments as Accompaniment[]
    assert.deepEqual(
      accompaniments.map((a) => a.employeeId),
      [mine.employee.id]
    )
  })
})

/**
 * Coût de l'accueil et des props partagées (#176) : plafonds de requêtes SQL
 * indépendants du nombre de candidats, barre latérale bornée et sans données
 * personnelles superflues.
 */
test.group('Conseiller — accueil : coût borné (#176)', (group) => {
  group.each.setup(() => truncateDb())

  async function seedFollowed(advisor: { id: number; organizationId: number }, count: number) {
    const employees = await EmployeeFactory.merge({
      organizationId: advisor.organizationId,
      advisorId: advisor.id,
      advisorNotes: 'Note privée du conseiller',
    }).createMany(count)
    await Promise.all(
      employees.map((employee) =>
        SupportPlanStepFactory.merge({
          employeeId: employee.id,
          status: APPOINTMENTS_STATUSES.SCHEDULED,
          scheduledAt: DateTime.now().plus({ days: 2 }),
          completed: false,
        }).createMany(2)
      )
    )
  }

  test('accueil : nombre de requêtes plafonné, indépendant du nombre de candidats', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    await seedFollowed(advisor, 2)
    const few = await countQueries(() =>
      client.get('/dashboard/conseiller').loginAs(advisor).withInertia()
    )

    await seedFollowed(advisor, ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES + 10)
    let response: Awaited<ReturnType<typeof client.get>> | undefined
    const many = await countQueries(async () => {
      response = await client.get('/dashboard/conseiller').loginAs(advisor).withInertia()
    })

    assert.equal(many, few)
    // auth (1) ; partage : équipe plateforme (1), barre latérale (1), notifications
    // (liste + compte des non lues : 2) ; accueil : 4 agrégats SQL.
    assert.isAtMost(many, 9)
    const props = assertPage(assert, response!, 'dashboard/conseiller/home/Home', [
      'accompanimentsTotal',
      'sidebarEmployees',
    ])
    assert.lengthOf(props.accompaniments as unknown[], ADVISOR_HOME_LIMITS.ACCOMPANIMENTS)
    assert.equal(props.accompanimentsTotal, ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES + 12)
  })

  test('prop sidebarEmployees : bornée, sans e-mail ni note privée ; plus de prop employees', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    await seedFollowed(advisor, ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES + 1)

    const response = await client.get('/dashboard/conseiller').loginAs(advisor).withInertia()

    const props = assertPage(assert, response, 'dashboard/conseiller/home/Home')
    assert.notProperty(props, 'employees')
    const sidebar = props.sidebarEmployees as { items: Record<string, unknown>[]; total: number }
    assert.lengthOf(sidebar.items, ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES)
    assert.equal(sidebar.total, ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES + 1)
    for (const item of sidebar.items) {
      assert.sameMembers(Object.keys(item), ['id', 'name', 'onboarded'])
    }
    assert.notInclude(JSON.stringify(sidebar), 'Note privée du conseiller')
  })

  test('rechargement partiel : ni barre latérale ni notifications recalculées', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    await seedFollowed(advisor, 3)

    let response: Awaited<ReturnType<typeof client.get>> | undefined
    const queries = await countQueries(
      async () => {
        response = await client
          .get('/dashboard/conseiller')
          .loginAs(advisor)
          .withInertiaPartialReload('dashboard/conseiller/home/Home', ['stats'])
      },
      { table: 'notifications' }
    )

    assert.equal(queries, 0)
    const props = response!.inertiaProps as Record<string, unknown>
    assert.property(props, 'stats')
    assert.notProperty(props, 'sidebarEmployees')
    assert.notProperty(props, 'notifications')
  })

  test('candidat : réponse Inertia standard plafonnée, sans barre latérale', async ({
    client,
    assert,
  }) => {
    const { user } = await createCandidate()

    let response: Awaited<ReturnType<typeof client.get>> | undefined
    const queries = await countQueries(async () => {
      response = await client.get('/dashboard/candidat').loginAs(user).withInertia()
    })

    response!.assertStatus(200)
    assert.notProperty(response!.inertiaProps, 'sidebarEmployees')
    assert.notProperty(response!.inertiaProps, 'employees')
    // Mesuré à 13 : auth, fiche, droits, accueil candidat (fiche et relations),
    // notifications (liste + compte des non lues).
    assert.isAtMost(queries, 13)
  })
})
