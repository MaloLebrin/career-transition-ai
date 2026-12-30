import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import type { ExerciceResultType } from '#shared/constants/exercises'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdvisor,
  createEmployeeFor,
  createPlatformOrganization,
  createUser,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Plan d'accompagnement, fiche conseiller (#219) : étape « validée » recalculée
 * à chaque écriture qui la concerne, validation manuelle des étapes sans
 * exercice, numérotation sans trou et notes par exercice.
 */
const { DISC, VALUES } = EXERCICE_RESULTS_TYPES

const base = (employee: Employee) => `/dashboard/conseiller/employees/${employee.id}`

async function seedStep(
  employee: Employee,
  exercises: ExerciceResultType[],
  fields: Partial<SupportPlanStep> = {}
) {
  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    isLocked: false,
    ...fields,
  }).create()
  await Promise.all(
    exercises.map((exerciseType, sortOrder) =>
      SupportPlanStepExerciseFactory.merge({
        supportPlanStepId: step.id,
        exerciseType,
        sortOrder,
      }).create()
    )
  )
  return step
}

const seedResult = (
  employee: Employee,
  type: ExerciceResultType,
  status: 'completed' | 'draft' = exerciceResultStatusValues.COMPLETED
) => ExerciseResultFactory.merge({ employeeId: employee.id, type, status }).create()

async function isCompleted(step: SupportPlanStep) {
  const stored = await SupportPlanStep.findOrFail(step.id)
  return stored.completed
}

test.group('Conseiller — étape validée recalculée (#219)', (group) => {
  let advisor: User
  let employee: Employee

  group.each.setup(async () => {
    const cleanup = await truncateDb()
    advisor = await createAdvisor()
    employee = await createEmployeeFor(advisor)
    return cleanup
  })

  test('réinitialiser un exercice invalide les étapes qui le portent, pas les autres', async ({
    client,
    assert,
  }) => {
    const withDisc = await seedStep(employee, [DISC], { completed: true })
    const locked = await seedStep(employee, [DISC], { completed: true, isLocked: true })
    const withValues = await seedStep(employee, [VALUES], { completed: true })
    await seedResult(employee, DISC)
    await seedResult(employee, VALUES)

    await client
      .delete(`${base(employee)}/exercises/results/${DISC}`)
      .loginAs(advisor)
      .withInertia()
      .redirects(0)

    assert.isFalse(await isCompleted(withDisc))
    assert.isFalse(await isCompleted(locked))
    assert.isTrue(await isCompleted(withValues))
  })

  test('ajouter un exercice non fait rouvre l’étape, le retirer la valide', async ({
    client,
    assert,
  }) => {
    const step = await seedStep(employee, [DISC], { completed: true })
    await seedResult(employee, DISC)
    const save = (associatedExercises: ExerciceResultType[]) =>
      client
        .put(`${base(employee)}/steps/${step.id}`)
        .json({ associatedExercises })
        .loginAs(advisor)
        .withInertia()
        .redirects(0)

    await save([DISC, VALUES])
    assert.isFalse(await isCompleted(step))

    await save([DISC])
    assert.isTrue(await isCompleted(step))

    // Plus aucun exercice : la validation devient manuelle, l'étape est à faire.
    await save([])
    assert.isFalse(await isCompleted(step))
  })

  test('la modification d’une étape ne force pas sa validation', async ({ client, assert }) => {
    const step = await seedStep(employee, [DISC])

    await client
      .put(`${base(employee)}/steps/${step.id}`)
      .json({ title: 'Bilan', completed: true })
      .loginAs(advisor)
      .withInertia()
      .redirects(0)

    assert.isFalse(await isCompleted(step))
  })

  test('étape sans exercice : validée puis rouverte à la main', async ({ client, assert }) => {
    const step = await seedStep(employee, [])
    const post = (action: string) =>
      client
        .post(`${base(employee)}/steps/${step.id}/${action}`)
        .loginAs(advisor)
        .withInertia()
        .redirects(0)

    const complete = await post('complete')
    complete.assertStatus(302)
    assert.equal(complete.flashMessage('success'), 'RDV validé')
    assert.isTrue(await isCompleted(step))

    const reopen = await post('reopen')
    assert.equal(reopen.flashMessage('success'), 'RDV rouvert')
    assert.isFalse(await isCompleted(step))
  })

  test('étape avec exercices : validation et réouverture manuelles refusées (409)', async ({
    client,
    assert,
  }) => {
    const step = await seedStep(employee, [DISC])

    for (const action of ['complete', 'reopen']) {
      const response = await client
        .post(`${base(employee)}/steps/${step.id}/${action}`)
        .header('Accept', 'application/json')
        .loginAs(advisor)
        .redirects(0)
      response.assertStatus(409)
    }
    assert.isFalse(await isCompleted(step))
  })

  test('validation manuelle : 404 hors de l’organisation et pour un expert non assigné (#218)', async ({
    client,
    assert,
  }) => {
    const step = await seedStep(employee, [])
    const expert = await createUser(USERS_ROLES.EXPERT, await createPlatformOrganization())

    for (const [actor, status] of [
      [await createAdvisor(), 404],
      [expert, 404],
    ] as const) {
      const response = await client
        .post(`${base(employee)}/steps/${step.id}/complete`)
        .loginAs(actor)
        .redirects(0)
      response.assertStatus(status)
    }
    assert.isFalse(await isCompleted(step))
  })
})

test.group('Conseiller — numérotation des RDV (#219)', (group) => {
  group.each.setup(() => truncateDb())

  test('la suppression renumérote le plan, affiché dans l’ordre', async ({ client, assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const third = await seedStep(employee, [], { sortOrder: 2 })
    const first = await seedStep(employee, [], { sortOrder: 0 })
    const second = await seedStep(employee, [], { sortOrder: 1 })

    await client
      .delete(`${base(employee)}/steps/${first.id}`)
      .loginAs(advisor)
      .withInertia()
      .redirects(0)

    const response = await client.get(base(employee)).loginAs(advisor).withInertia()
    const props = assertPage(assert, response, 'dashboard/conseiller/employees/Detail')
    const plan = (props.employee as { plan: Array<{ id: number; sortOrder: number }> }).plan
    assert.deepEqual(
      plan.map((step) => [step.id, step.sortOrder]),
      [
        [second.id, 0],
        [third.id, 1],
      ]
    )
  })
})

test.group('Conseiller — notes de la vue d’étape (#219)', (group) => {
  group.each.setup(() => truncateDb())

  test('notes de chaque exercice et du RDV, sans celles des autres étapes', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const step = await seedStep(employee, [DISC, VALUES])
    const otherStep = await seedStep(employee, [], { sortOrder: 1 })
    const disc = await seedResult(employee, DISC)
    const values = await seedResult(employee, VALUES, exerciceResultStatusValues.DRAFT)
    const note = (links: { supportPlanStepId?: number; exerciseResultId?: number }) =>
      NoteFactory.merge({
        organizationId: advisor.organizationId,
        employeeId: employee.id,
        authorId: advisor.id,
        ...links,
      }).create()
    const expected = [
      await note({ exerciseResultId: disc.id }),
      await note({ exerciseResultId: values.id }),
      await note({ supportPlanStepId: step.id }),
    ]
    await note({ supportPlanStepId: otherStep.id })
    await note({})

    const response = await client
      .get(`${base(employee)}/steps/${step.id}`)
      .loginAs(advisor)
      .withInertia()

    const props = assertPage(assert, response, 'dashboard/conseiller/employees/StepDetail')
    assert.sameMembers(
      (props.notes as Array<{ id: number }>).map((n) => n.id),
      expected.map((n) => n.id)
    )
    assert.sameDeepMembers(
      (props.results as Array<{ id: number; status: string }>).map((r) => [r.id, r.status]),
      [
        [disc.id, 'completed'],
        [values.id, 'draft'],
      ]
    )
  })

  test('sans aucun résultat, les notes du RDV sont disponibles', async ({ client, assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const step = await seedStep(employee, [DISC])
    const note = await NoteFactory.merge({
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
      supportPlanStepId: step.id,
    }).create()

    const response = await client
      .get(`${base(employee)}/steps/${step.id}`)
      .loginAs(advisor)
      .withInertia()

    const props = assertPage(assert, response, 'dashboard/conseiller/employees/StepDetail')
    assert.deepEqual(
      (props.notes as Array<{ id: number }>).map((n) => n.id),
      [note.id]
    )
  })
})
