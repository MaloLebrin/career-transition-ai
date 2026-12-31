import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import Notification from '#models/notification'
import type SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createOrganization,
  createPlatformOrganization,
  createUser,
} from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/** Statut et export `.ics` d'un rendez-vous (#237) : droits et effets, par HTTP. */
const { SCHEDULED, COMPLETED, CANCELLED, NO_SHOW } = APPOINTMENTS_STATUSES

const inDays = (days: number) => DateTime.now().plus({ days }).startOf('hour')
const teamStep = (employee: Employee, step: SupportPlanStep) =>
  `/dashboard/conseiller/employees/${employee.id}/steps/${step.id}`

const createAppointment = (employee: Employee, overrides: Partial<SupportPlanStep> = {}) =>
  SupportPlanStepFactory.merge({
    employeeId: employee.id,
    isLocked: false,
    scheduledAt: inDays(5),
    ...overrides,
  }).create()

async function cabinet() {
  const organization = await createOrganization()
  const advisor = await createAdvisor(organization)
  return { organization, advisor, ...(await createCandidate({ organization, advisor })) }
}

async function typesFor(user: User) {
  const notifications = await Notification.query().where('userId', user.id).orderBy('id')
  return notifications.map(({ type }) => type)
}

test.group('Rendez-vous — statut (#237)', (group) => {
  group.each.setup(() => truncateDb())

  test('annuler puis rétablir : verrou, validation et exercices de l’étape intacts', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await cabinet()
    const step = await createAppointment(employee)
    await SupportPlanStepExerciseFactory.merge({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.VALUES,
      sortOrder: 0,
    }).create()
    const put = (status: string) =>
      client
        .put(`${teamStep(employee, step)}/appointment-status`)
        .json({ status })
        .loginAs(advisor)
        .withInertia()
        .redirects(0)

    const cancelled = await put(CANCELLED)
    cancelled.assertStatus(303)
    assert.equal(cancelled.flashMessage('success'), 'Statut enregistré : RDV annulé')
    await step.refresh()
    assert.equal(step.status, CANCELLED)
    assert.isFalse(step.isLocked)
    assert.isFalse(step.completed)

    const exercise = await client
      .get(`/dashboard/candidat/exercises/${EXERCICE_RESULTS_TYPES.VALUES}`)
      .loginAs(user)
      .withInertia()
    assert.isTrue((exercise.body() as { props: { accessGranted: boolean } }).props.accessGranted)

    await put(SCHEDULED)
    await step.refresh()
    assert.equal(step.status, SCHEDULED)
    assert.deepEqual(await typesFor(user), [
      NOTIFICATION_TYPES.APPOINTMENT_CANCELLED,
      NOTIFICATION_TYPES.APPOINTMENT_SCHEDULED,
    ])
  })

  test('« terminé » et « absent » : 409 avant l’heure, acceptés après', async ({
    client,
    assert,
  }) => {
    const { advisor, employee } = await cabinet()
    for (const status of [COMPLETED, NO_SHOW]) {
      const coming = await createAppointment(employee)
      const past = await createAppointment(employee, { scheduledAt: inDays(-1) })
      const refused = await client
        .put(`${teamStep(employee, coming)}/appointment-status`)
        .accept('json')
        .json({ status })
        .loginAs(advisor)
      refused.assertStatus(409)
      await client
        .put(`${teamStep(employee, past)}/appointment-status`)
        .json({ status })
        .loginAs(advisor)
        .withInertia()
        .redirects(0)

      await coming.refresh()
      await past.refresh()
      assert.equal(coming.status, SCHEDULED)
      assert.equal(past.status, status)
    }
  })

  test('autre organisation, collègue ou étape d’un autre candidat → 404 ; candidat refusé', async ({
    client,
    assert,
  }) => {
    const { organization, advisor, user, employee } = await cabinet()
    const other = await createCandidate({ organization, advisor })
    const step = await createAppointment(employee)
    const url = `${teamStep(employee, step)}/appointment-status`
    const attempt = (target: string, account: User) =>
      client.put(target).accept('json').json({ status: CANCELLED }).loginAs(account).redirects(0)

    const stranger = await attempt(url, await createAdvisor())
    stranger.assertStatus(404)
    const colleague = await attempt(url, await createAdvisor(organization))
    colleague.assertStatus(404)
    const mismatch = await attempt(`${teamStep(other.employee, step)}/appointment-status`, advisor)
    mismatch.assertStatus(404)
    const candidate = await attempt(url, user)
    assert.include([302, 303, 403], candidate.status())

    await step.refresh()
    assert.equal(step.status, SCHEDULED)
  })

  test('particulier : son expert peut annuler, un autre expert non', async ({ client, assert }) => {
    const platform = await createPlatformOrganization()
    const expert = await createUser(USERS_ROLES.EXPERT, platform)
    const { employee } = await createB2cCandidate({ expert })
    const step = await createAppointment(employee)
    const put = async (account: User) =>
      client
        .put(`${teamStep(employee, step)}/appointment-status`)
        .accept('json')
        .json({ status: CANCELLED })
        .loginAs(account)
        .redirects(0)

    const refused = await put(await createUser(USERS_ROLES.EXPERT, platform))
    refused.assertStatus(404)
    await put(expert)
    await step.refresh()
    assert.equal(step.status, CANCELLED)
  })

  test('annulé : absent des rendez-vous à venir, toujours dans le plan', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await cabinet()
    await createAppointment(employee, { status: CANCELLED })
    const kept = await createAppointment(employee, { scheduledAt: inDays(8) })

    const home = await client.get('/dashboard/conseiller').loginAs(advisor).withInertia()
    const props = (home.body() as { props: Record<string, any> }).props
    const upcoming = JSON.stringify(props).match(/"stepId":\d+/g) ?? []
    assert.isNotEmpty(upcoming)
    assert.isTrue(upcoming.every((entry) => entry === `"stepId":${kept.id}`))

    const candidateHome = await client.get('/dashboard/candidat').loginAs(user).withInertia()
    assert.include(JSON.stringify(candidateHome.body()), `"status":"${CANCELLED}"`)
  })

  test('modifié par un admin : le conseiller est prévenu dans l’application, sans nom', async ({
    client,
    assert,
  }) => {
    const { organization, advisor, employee } = await cabinet()
    const admin = await createAdmin(organization)
    const step = await createAppointment(employee)

    await client
      .put(`${teamStep(employee, step)}/appointment-status`)
      .json({ status: CANCELLED })
      .loginAs(admin)
      .withInertia()
      .redirects(0)

    const [notice, ...others] = await Notification.query().where('userId', advisor.id)
    assert.lengthOf(others, 0)
    assert.equal(notice.title, `Rendez-vous annulé — candidat #${employee.id}`)
    assert.notInclude(JSON.stringify(notice.serialize()), employee.name)
    assert.equal(notice.meta?.employeeId, employee.id)
    assert.lengthOf(await Notification.query().where('userId', admin.id), 0)
  })
})

test.group('Rendez-vous — export .ics (#237)', (group) => {
  group.each.setup(() => truncateDb())

  test('téléchargé par le candidat et par son équipe', async ({ client, assert }) => {
    const { advisor, user, employee } = await cabinet()
    const step = await createAppointment(employee)
    const downloads: Array<[string, User]> = [
      [`/dashboard/candidat/steps/${step.id}/calendar`, user],
      [`${teamStep(employee, step)}/calendar`, advisor],
    ]
    for (const [url, account] of downloads) {
      const response = await client.get(url).loginAs(account)
      response.assertStatus(200)
      response.assertHeader('content-type', 'text/calendar; charset=utf-8')
      response.assertHeader('cache-control', 'private, no-store')
      assert.match(response.header('content-disposition')!, /^attachment; .*rendez-vous-\d+\.ics/)
      assert.match(response.text(), /^BEGIN:VCALENDAR\r\n/)
    }
  })

  test('404 : étape verrouillée ou d’un autre candidat, sans date, autre organisation', async ({
    client,
  }) => {
    const { advisor, user, employee } = await cabinet()
    const stranger = await cabinet()
    const open = await createAppointment(employee)
    const locked = await createAppointment(employee, { isLocked: true })
    const undated = await createAppointment(employee, { scheduledAt: null })
    const candidateUrl = (step: SupportPlanStep) => `/dashboard/candidat/steps/${step.id}/calendar`

    const refused: Array<[string, User]> = [
      [candidateUrl(locked), user],
      [candidateUrl(undated), user],
      [candidateUrl(open), stranger.user],
      [`${teamStep(employee, undated)}/calendar`, advisor],
      [`${teamStep(employee, open)}/calendar`, stranger.advisor],
    ]
    for (const [url, account] of refused) {
      const response = await client.get(url).loginAs(account)
      response.assertStatus(404)
    }
  })

  test('sans connexion : aucun fichier', async ({ client, assert }) => {
    const { employee } = await cabinet()
    const step = await createAppointment(employee)
    const response = await client.get(`/dashboard/candidat/steps/${step.id}/calendar`).redirects(0)
    assert.notEqual(response.status(), 200)
  })
})
