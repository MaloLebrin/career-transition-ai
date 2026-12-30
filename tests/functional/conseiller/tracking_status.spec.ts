import Employee from '#models/employee'
import Notification from '#models/notification'
import Organization from '#models/organization'
import { EMPLOYEES_STATUS, employeeStatusPath } from '#shared/constants/employee'
import { createAdmin, createAdvisor, createCandidate } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Statut de suivi posé depuis la fiche (#228). Le périmètre (404 pour un collègue
 * ou un autre cabinet) est couvert par l'inventaire de `advisor_scope.spec.ts`.
 */
test.group('Conseiller — statut de suivi (#228)', (group) => {
  group.each.setup(() => truncateDb())

  async function setup(onboarded = true) {
    const admin = await createAdmin()
    const organization = await Organization.findOrFail(admin.organizationId)
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor, onboarded })
    return { admin, advisor, user, employee }
  }

  const statusOf = async (employee: Employee) => {
    const { status } = await Employee.findOrFail(employee.id)
    return status
  }

  test('le conseiller puis l’admin changent le statut', async ({ client, assert }) => {
    const { admin, advisor, employee } = await setup()

    for (const [actor, status] of [
      [advisor, EMPLOYEES_STATUS.ON_HOLD],
      [admin, EMPLOYEES_STATUS.COMPLETED],
    ] as const) {
      const response = await client
        .put(employeeStatusPath(employee.id))
        .loginAs(actor)
        .redirects(0)
        .json({ status })

      response.assertStatus(302)
      assert.equal(response.flashMessage('success'), 'Statut mis à jour.')
      assert.equal(await statusOf(employee), status)
    }
  })

  test('en pause ou terminé : le candidat garde son accès et n’est pas notifié', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await setup()

    for (const status of [EMPLOYEES_STATUS.ON_HOLD, EMPLOYEES_STATUS.COMPLETED]) {
      await client
        .put(employeeStatusPath(employee.id))
        .loginAs(advisor)
        .redirects(0)
        .json({ status })
      const home = await client.get('/dashboard/candidat').loginAs(user).withInertia()
      home.assertStatus(200)
    }
    assert.lengthOf(await Notification.query().where('userId', user.id), 0)
  })

  test('archiver puis restaurer rend le statut choisi', async ({ client, assert }) => {
    const { advisor, employee } = await setup()
    await employee.merge({ status: EMPLOYEES_STATUS.ON_HOLD }).save()
    const url = `/dashboard/conseiller/employees/${employee.id}`

    await client.post(`${url}/archive`).loginAs(advisor).withInertia().redirects(0)
    assert.equal(await statusOf(employee), EMPLOYEES_STATUS.ARCHIVED)
    await client.post(`${url}/restore`).loginAs(advisor).withInertia().redirects(0)
    assert.equal(await statusOf(employee), EMPLOYEES_STATUS.ON_HOLD)
  })

  test('fiche archivée ou en onboarding : 409, statut inchangé', async ({ client, assert }) => {
    const pending = await setup(false)
    const archived = await setup()
    await archived.employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()

    for (const { advisor, employee } of [pending, archived]) {
      const before = await statusOf(employee)
      const response = await client
        .put(employeeStatusPath(employee.id))
        .loginAs(advisor)
        .redirects(0)
        .json({ status: EMPLOYEES_STATUS.ON_HOLD })
      response.assertStatus(409)
      assert.equal(await statusOf(employee), before)
    }
  })

  test('ni `archived` ni `onboarding` ne passent par cette route', async ({ client, assert }) => {
    const { advisor, employee } = await setup()

    for (const status of [EMPLOYEES_STATUS.ARCHIVED, EMPLOYEES_STATUS.ONBOARDING]) {
      const response = await client
        .put(employeeStatusPath(employee.id))
        .loginAs(advisor)
        .redirects(0)
        .header('accept', 'application/json')
        .json({ status })
      response.assertStatus(422)
    }
    assert.equal(await statusOf(employee), EMPLOYEES_STATUS.ACTIVE)
  })

  test('le statut d’avant l’archivage n’est jamais envoyé au navigateur', async ({
    client,
    assert,
  }) => {
    const { advisor, employee } = await setup()
    await employee
      .merge({ status: EMPLOYEES_STATUS.ARCHIVED, statusBeforeArchive: EMPLOYEES_STATUS.COMPLETED })
      .save()
    const response = await client
      .get(`/dashboard/conseiller/employees/${employee.id}`)
      .loginAs(advisor)
      .withInertia()
    response.assertStatus(200)
    assert.notInclude(response.text(), 'tatusBeforeArchive')
    assert.notInclude(response.text(), 'status_before_archive')
  })
})
