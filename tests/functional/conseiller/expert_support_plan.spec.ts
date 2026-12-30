import { EmployeeFactory } from '#database/factories/employee_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createEmployeeFor,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
  createUser,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'

/**
 * Plan d'accompagnement géré par l'équipe de la plateforme (#218) : l'expert
 * gère le plan des particuliers qui lui sont assignés, comme un conseiller celui
 * de ses candidats ; non assigné, chaque route répond 404. La page n'annonce les
 * actions (`canManagePlan`) que si le serveur les accepte.
 */
const recordUrl = (employeeId: number) => `/dashboard/conseiller/employees/${employeeId}`
const stepsUrl = (employeeId: number) => `${recordUrl(employeeId)}/steps`

const createExpert = async () => createUser(USERS_ROLES.EXPERT, await createPlatformOrganization())

const createStep = (employee: Employee, overrides: Partial<SupportPlanStep> = {}) =>
  SupportPlanStepFactory.merge({
    employeeId: employee.id,
    title: 'Intacte',
    isLocked: true,
    completed: false,
    sortOrder: 0,
    ...overrides,
  } as never).create()

/**
 * Statut de chaque route du plan, lecture comprise, la suppression en dernier.
 * Écritures hors Inertia : en Inertia, un 404 de domaine devient flash +
 * redirection, indiscernable d'un succès.
 */
async function planStatuses(client: ApiClient, user: User, employee: Employee, stepId: number) {
  const step = `${stepsUrl(employee.id)}/${stepId}`
  const requests = {
    lire: client.get(step).withInertia(),
    créer: client.post(stepsUrl(employee.id)).json({ title: 'Nouvelle' }),
    modifier: client.put(step).json({ title: 'Modifiée' }),
    déverrouiller: client.post(`${step}/unlock`),
    verrouiller: client.post(`${step}/lock`),
    valider: client.post(`${step}/complete`),
    rouvrir: client.post(`${step}/reopen`),
    supprimer: client.delete(step),
  }
  const statuses: Array<[string, number]> = []
  for (const [action, request] of Object.entries(requests)) {
    const response = await request.loginAs(user).redirects(0)
    statuses.push([action, response.status()])
  }
  return Object.fromEntries(statuses)
}

/** Même réponse sur toutes les routes du plan. */
const everywhere = (status: number) =>
  Object.fromEntries(
    [
      'lire',
      'créer',
      'modifier',
      'déverrouiller',
      'verrouiller',
      'valider',
      'rouvrir',
      'supprimer',
    ].map((action) => [action, status])
  )

const ACCEPTED = {
  lire: 200,
  créer: 302,
  modifier: 302,
  déverrouiller: 302,
  verrouiller: 302,
  valider: 302,
  rouvrir: 302,
  supprimer: 302,
}

test.group('Plan d’un particulier — routes par rôle (#218)', (group) => {
  group.each.setup(() => truncateDb())

  for (const [label, createMember] of [
    ['expert assigné (rôle expert)', createExpert],
    ['expert interne assigné (rôle advisor)', createInHouseExpert],
  ] as const) {
    test(`${label} : toutes les actions sont acceptées`, async ({ client, assert }) => {
      const expert = await createMember()
      const { employee } = await createB2cCandidate({ expert, paid: true })
      const step = await createStep(employee)

      assert.deepEqual(await planStatuses(client, expert, employee, step.id), ACCEPTED)

      const plan = await SupportPlanStep.query().where('employeeId', employee.id)
      assert.deepEqual(
        plan.map(({ title, advisorId, sortOrder }) => ({ title, advisorId, sortOrder })),
        [{ title: 'Nouvelle', advisorId: expert.id, sortOrder: 0 }]
      )
    })

    test(`${label.replace('assigné', 'non assigné')} : 404 partout, plan intact`, async ({
      client,
      assert,
    }) => {
      const stranger = await createMember()
      const { employee } = await createB2cCandidate({ expert: await createExpert(), paid: true })
      const step = await createStep(employee)

      assert.deepEqual(await planStatuses(client, stranger, employee, step.id), everywhere(404))

      const plan = await SupportPlanStep.query().where('employeeId', employee.id)
      assert.deepEqual(
        plan.map(({ title, isLocked, completed }) => ({ title, isLocked, completed })),
        [{ title: 'Intacte', isLocked: true, completed: false }]
      )
    })
  }

  test('réassigné à un autre expert : l’ancien perd le plan, le nouveau le reprend', async ({
    client,
    assert,
  }) => {
    const [former, current] = [await createExpert(), await createExpert()]
    const { employee } = await createB2cCandidate({ expert: former, paid: true })
    const step = await createStep(employee, { advisorId: former.id })
    await employee.merge({ advisorId: current.id }).save()

    assert.deepEqual(await planStatuses(client, former, employee, step.id), everywhere(404))
    assert.deepEqual(await planStatuses(client, current, employee, step.id), ACCEPTED)
  })

  test('admin de la plateforme : accepté ; super admin : 403 ; cabinet : 404', async ({
    client,
    assert,
  }) => {
    const admin = await createAdmin(await createPlatformOrganization())
    const { employee } = await createB2cCandidate({ expert: await createExpert() })
    const step = await createStep(employee)

    const superAdmin = await createSuperAdmin()
    assert.deepEqual(await planStatuses(client, superAdmin, employee, step.id), everywhere(403))
    for (const outsider of [await createAdvisor(), await createAdmin()]) {
      assert.deepEqual(await planStatuses(client, outsider, employee, step.id), everywhere(404))
    }
    assert.deepEqual(await planStatuses(client, admin, employee, step.id), ACCEPTED)
  })
})

test.group('Plan d’un candidat de cabinet (#218, #230)', (group) => {
  group.each.setup(() => truncateDb())

  test('le conseiller assigné et l’admin gèrent le plan, un collègue reçoit 404', async ({
    client,
    assert,
  }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const employee = await createEmployeeFor(advisor)

    const colleague = await createAdvisor(organization)
    const intact = await createStep(employee)
    assert.deepEqual(await planStatuses(client, colleague, employee, intact.id), everywhere(404))

    for (const member of [advisor, await createAdmin(organization)]) {
      const step = await createStep(employee)
      const page = await client.get(recordUrl(employee.id)).loginAs(member).withInertia()
      const props = assertPage(assert, page, 'dashboard/conseiller/employees/Detail')
      assert.isTrue(props.canManagePlan)
      assert.isNull(props.exerciseAccess)
      assert.deepEqual(await planStatuses(client, member, employee, step.id), ACCEPTED)
    }
  })

  test('un expert rattaché à un cabinet reste borné à ses candidats assignés', async ({
    client,
    assert,
  }) => {
    const organization = await createOrganization()
    const expert = await createUser(USERS_ROLES.EXPERT, organization)
    const [mine, other] = await Promise.all(
      [expert.id, null].map((advisorId) =>
        EmployeeFactory.merge({
          organizationId: organization.id,
          advisorId,
          userId: null,
          status: EMPLOYEES_STATUS.ACTIVE,
        }).create()
      )
    )

    const page = await client.get(recordUrl(mine.id)).loginAs(expert).withInertia()
    const props = assertPage(assert, page, 'dashboard/conseiller/employees/Detail')
    assert.isTrue(props.canManagePlan)
    const refused = await client.get(recordUrl(other.id)).loginAs(expert).withInertia()
    refused.assertStatus(404)

    for (const [employee, status] of [
      [mine, 302],
      [other, 404],
    ] as const) {
      const response = await client
        .post(stepsUrl(employee.id))
        .json({ title: 'Nouvelle' })
        .loginAs(expert)
        .redirects(0)
      response.assertStatus(status)
    }
  })
})

test.group('Fiche d’un particulier — actions annoncées à l’équipe (#218)', (group) => {
  group.each.setup(() => truncateDb())

  test('expert assigné : actions ouvertes et accès du particulier aux exercices', async ({
    client,
    assert,
  }) => {
    const expert = await createExpert()
    for (const paid of [false, true]) {
      const { employee } = await createB2cCandidate({ expert, paid })

      const page = await client.get(recordUrl(employee.id)).loginAs(expert).withInertia()

      const props = assertPage(assert, page, 'dashboard/conseiller/employees/Detail')
      assert.isTrue(props.canManagePlan)
      const access = props.exerciseAccess as ExerciseAccess
      assert.equal(access.accountType, ACCOUNT_TYPES.B2C)
      assert.equal(access.hasPaidAccess, paid)
      assert.equal(access.unlockedExerciseSlugs.includes(EXERCICE_RESULTS_TYPES.DISC), paid)
    }
  })

  test('expert non assigné : la fiche répond 404', async ({ client }) => {
    const { employee } = await createB2cCandidate({ expert: await createExpert() })

    const response = await client
      .get(recordUrl(employee.id))
      .loginAs(await createExpert())
      .withInertia()
      .redirects(0)

    response.assertStatus(404)
  })
})
