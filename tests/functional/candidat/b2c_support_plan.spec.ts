import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import Notification from '#models/notification'
import SupportPlanStep from '#models/support_plan_step'
import { EXERCISE_LOCK_REASONS } from '#shared/constants/b2c'
import {
  EXERCICE_RESULTS_TYPES,
  exerciceResultStatusValues,
  type ExerciceResultType,
} from '#shared/constants/exercises'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createB2cCandidate,
  createCandidate,
  createPlatformOrganization,
  createUser,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Plan d'accompagnement d'un particulier (#218). Une étape propose, elle
 * n'ouvre ni ne ferme rien : exercices et résultats restent ouverts par le
 * forfait (`ExerciseAccessService`), avec ou sans plan.
 */
const { DISC, MOTIVATION } = EXERCICE_RESULTS_TYPES
const SECRET_ANSWER = 'reponse-confidentielle-disc'
const INTERNAL_NOTE = 'note-interne-de-l-expert'

const createExpert = async () => createUser(USERS_ROLES.EXPERT, await createPlatformOrganization())

async function createStepWith(
  employee: Employee,
  exercises: ExerciceResultType[],
  overrides: Partial<SupportPlanStep> = {}
) {
  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    isLocked: false,
    completed: false,
    ...overrides,
  } as never).create()
  for (const [sortOrder, exerciseType] of exercises.entries()) {
    await SupportPlanStepExerciseFactory.merge({
      supportPlanStepId: step.id,
      exerciseType,
      sortOrder,
    }).create()
  }
  return step
}

test.group('Particulier — le plan n’ouvre rien de payant (#218)', (group) => {
  group.each.setup(() => truncateDb())

  test('non payé : un exercice payant proposé reste fermé, page, brouillon et résultat', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ expert: await createExpert() })
    await createStepWith(employee, [DISC])

    const page = await client
      .get(`/dashboard/candidat/exercises/${DISC}`)
      .loginAs(user)
      .withInertia()
    const props = assertPage(assert, page, 'dashboard/employee/exercises/Home')
    assert.isFalse(props.accessGranted)
    assert.equal(props.lockedReason, EXERCISE_LOCK_REASONS.PAYMENT)

    for (const action of ['draft', 'result']) {
      await client
        .post(`/dashboard/candidat/exercises/${DISC}/${action}`)
        .json({ data: { answers: {} } })
        .loginAs(user)
        .withInertia()
        .redirects(0)
    }
    assert.lengthOf(await ExerciseResult.query().where('employeeId', employee.id), 0)
  })

  test('non payé : l’étape affiche l’exercice payant fermé, terminé ou non', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ expert: await createExpert() })
    const step = await createStepWith(employee, [DISC])
    const open = async () => {
      const response = await client
        .get(`/dashboard/candidat/steps/${step.id}`)
        .loginAs(user)
        .withInertia()
      return assertPage(assert, response, 'dashboard/candidat/StepDetail')
    }

    const before = await open()
    assert.deepEqual(before.results, [])
    const access = before.exerciseAccess as ExerciseAccess
    assert.isFalse(access.hasPaidAccess)
    assert.notInclude(access.unlockedExerciseSlugs, DISC)

    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: DISC,
      status: exerciceResultStatusValues.COMPLETED,
      data: { answer: SECRET_ANSWER },
      qualitativeAnalysis: SECRET_ANSWER,
    }).create()

    const after = await open()
    assert.notInclude(JSON.stringify(after), SECRET_ANSWER)
    assert.isTrue((after.results as Array<{ locked?: boolean }>)[0].locked)
  })

  test('payé : l’exercice proposé et son résultat sont ouverts', async ({ client, assert }) => {
    const { user, employee } = await createB2cCandidate({
      expert: await createExpert(),
      paid: true,
    })
    const step = await createStepWith(employee, [DISC])
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: DISC,
      status: exerciceResultStatusValues.COMPLETED,
      data: { answer: SECRET_ANSWER },
    }).create()

    const response = await client
      .get(`/dashboard/candidat/steps/${step.id}`)
      .loginAs(user)
      .withInertia()

    const props = assertPage(assert, response, 'dashboard/candidat/StepDetail')
    assert.include((props.exerciseAccess as ExerciseAccess).unlockedExerciseSlugs, DISC)
    assert.include(JSON.stringify(props.results), SECRET_ANSWER)
  })

  test('une étape verrouillée ne ferme rien : les exercices ouverts le restent', async ({
    client,
    assert,
  }) => {
    for (const paid of [false, true]) {
      const { user, employee } = await createB2cCandidate({ expert: await createExpert(), paid })
      const home = async () => {
        const response = await client.get('/dashboard/candidat').loginAs(user).withInertia()
        return assertPage(assert, response, 'dashboard/employee/home/Home')
      }
      const without = await home()

      await createStepWith(employee, [MOTIVATION, DISC], { isLocked: true })
      const withPlan = await home()

      assert.deepEqual(withPlan.exerciseAccess, without.exerciseAccess)
      assert.equal(withPlan.totalExercises, without.totalExercises)
      const type = paid ? DISC : MOTIVATION
      const page = await client
        .get(`/dashboard/candidat/exercises/${type}`)
        .loginAs(user)
        .withInertia()
      assert.isTrue(assertPage(assert, page, 'dashboard/employee/exercises/Home').accessGranted)
    }
  })
})

test.group('Candidat — notes internes d’une étape (#218)', (group) => {
  group.each.setup(() => truncateDb())

  test('jamais envoyées, sur aucune page qui porte le plan', async ({ client, assert }) => {
    for (const { user, employee } of [
      await createB2cCandidate({ expert: await createExpert(), paid: true }),
      await createCandidate(),
    ]) {
      await createStepWith(employee, [MOTIVATION], { notes: INTERNAL_NOTE, isLocked: false })

      for (const path of [
        '/dashboard/candidat',
        '/dashboard/candidat/profile',
        `/dashboard/candidat/exercises/${MOTIVATION}`,
        '/dashboard/candidat/synthesis',
      ]) {
        const response = await client.get(path).loginAs(user).withInertia().redirects(0)
        response.assertStatus(200)
        assert.notInclude(JSON.stringify(response.body()), INTERNAL_NOTE, path)
      }
    }
  })
})

test.group('Particulier — notifications du plan (#218)', (group) => {
  group.each.setup(() => truncateDb())

  async function planned(client: any, body: Record<string, unknown>) {
    const expert = await createExpert()
    const { user, employee } = await createB2cCandidate({ expert, paid: true })
    await client
      .post(`/dashboard/conseiller/employees/${employee.id}/steps`)
      .json(body)
      .loginAs(expert)
      .withInertia()
      .redirects(0)
    const step = await SupportPlanStep.findByOrFail('employeeId', employee.id)
    const read = () => Notification.query().where('userId', user.id).orderBy('id')
    return { expert, user, employee, step, read }
  }

  test('étape ouverte et datée : une seule notification, son lien s’ouvre', async ({
    client,
    assert,
  }) => {
    const { user, read } = await planned(client, {
      title: 'Bilan',
      isLocked: false,
      scheduledAt: '2030-01-15T09:30:00.000Z',
    })

    const rows = await read()
    assert.deepEqual(
      rows.map(({ type }) => type),
      [NOTIFICATION_TYPES.APPOINTMENT_SCHEDULED]
    )
    const page = await client
      .get(rows[0].meta!.href as string)
      .loginAs(user)
      .withInertia()
    assertPage(assert, page, 'dashboard/candidat/StepDetail')
  })

  test('rendez-vous sur une étape verrouillée : le lien mène à l’accueil, qui l’affiche', async ({
    client,
    assert,
  }) => {
    const { expert, user, employee, step, read } = await planned(client, {
      title: 'Bilan',
      scheduledAt: '2030-01-15T09:30:00.000Z',
    })

    const [scheduled] = await read()
    assert.equal(scheduled.type, NOTIFICATION_TYPES.APPOINTMENT_SCHEDULED)
    const page = await client
      .get(scheduled.meta!.href as string)
      .loginAs(user)
      .withInertia()
    const props = assertPage(assert, page, 'dashboard/employee/home/Home')
    assert.deepEqual(
      (props.employee as { plan: Array<{ id: number }> }).plan.map(({ id }) => id),
      [step.id]
    )

    // Ouverture ensuite : un événement distinct, annoncé au nom de l'expert.
    await client
      .post(`/dashboard/conseiller/employees/${employee.id}/steps/${step.id}/unlock`)
      .loginAs(expert)
      .withInertia()
      .redirects(0)
    const rows = await read()
    assert.lengthOf(rows, 2)
    assert.equal(rows[1].type, NOTIFICATION_TYPES.STEP_UNLOCKED)
    assert.include(rows[1].body, 'expert')
    assert.notInclude(rows[1].body, 'conseiller')
  })
})
