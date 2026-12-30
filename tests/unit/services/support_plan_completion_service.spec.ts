import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { SupportPlanStepCompletionComputedError } from '#exceptions/support_plan_step_errors'
import type Employee from '#models/employee'
import SupportPlanStep from '#models/support_plan_step'
import { SupportPlanCompletionService } from '#services/support_plan_completion_service'
import type { ExerciceResultType } from '#shared/constants/exercises'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import { createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { allowRetiredExercises, attachRetiredExercise } from '#tests/support/retired_exercises'

const { DISC, VALUES, MOTIVATION } = EXERCICE_RESULTS_TYPES
const service = new SupportPlanCompletionService()

let employee: Employee

async function seedStep(types: ExerciceResultType[], fields: Partial<SupportPlanStep> = {}) {
  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    isLocked: false,
    ...fields,
  }).create()
  await Promise.all(
    types.map((exerciseType, sortOrder) =>
      SupportPlanStepExerciseFactory.merge({
        supportPlanStepId: step.id,
        exerciseType,
        sortOrder,
      }).create()
    )
  )
  return step
}

const seedResult = (type: ExerciceResultType, fields: Record<string, unknown> = {}) =>
  ExerciseResultFactory.merge({ employeeId: employee.id, type, ...fields }).create()

const recompute = (type: ExerciceResultType) =>
  db.transaction((trx) => service.recomputeForExercise(employee.id, type, trx))

async function isCompleted(step: SupportPlanStep) {
  await step.refresh()
  return step.completed
}

test.group('SupportPlanCompletionService (#219)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(async () => {
    const candidate = await createCandidate()
    employee = candidate.employee
  })

  test('validée quand tous ses exercices sont terminés, verrouillée ou non', async ({ assert }) => {
    const partial = await seedStep([DISC, VALUES])
    const open = await seedStep([DISC])
    const locked = await seedStep([DISC], { isLocked: true })
    await seedResult(DISC)

    await recompute(DISC)
    assert.isFalse(await isCompleted(partial))
    assert.isTrue(await isCompleted(open))
    assert.isTrue(await isCompleted(locked))

    await seedResult(VALUES)
    await recompute(VALUES)
    assert.isTrue(await isCompleted(partial))
  })

  test('un exercice retiré ne compte pas : étape mixte calculée, étape seule validée à la main (#228)', async ({
    assert,
  }) => {
    await allowRetiredExercises()
    const mixed = await seedStep([DISC])
    await attachRetiredExercise(mixed.id, 'competencies')
    const retiredOnly = await seedStep([])
    await attachRetiredExercise(retiredOnly.id, 'cv_analysis')

    await seedResult(DISC)
    await recompute(DISC)
    assert.isTrue(await isCompleted(mixed))
    assert.isFalse(await isCompleted(retiredOnly))

    await db.transaction((trx) => service.setManually(retiredOnly, true, trx))
    assert.isTrue(await isCompleted(retiredOnly))
  })

  test('un brouillon, même à 100 %, ne valide rien', async ({ assert }) => {
    const step = await seedStep([DISC], { completed: true })
    await seedResult(DISC, { status: exerciceResultStatusValues.DRAFT, progressPercent: 100 })

    await recompute(DISC)

    assert.isFalse(await isCompleted(step))
  })

  test("les résultats d'un autre candidat ne comptent pas, ses étapes non plus", async ({
    assert,
  }) => {
    const step = await seedStep([DISC])
    const other = await createCandidate()
    await seedResult(DISC, { employeeId: other.employee.id })
    const otherStep = await seedStep([DISC], { employeeId: other.employee.id })

    await recompute(DISC)

    assert.isFalse(await isCompleted(step))
    assert.isFalse(await isCompleted(otherStep))
  })

  test('étape inchangée : `updated_at` conservé', async ({ assert }) => {
    const step = await seedStep([DISC], { completed: true })
    await seedResult(DISC)
    await db
      .from('support_plan_steps')
      .where('id', step.id)
      .update({ updated_at: '2020-01-01T00:00:00Z' })

    await recompute(DISC)

    await step.refresh()
    assert.equal(step.updatedAt.toUTC().year, 2020)
  })

  test('`completedAt` : posée à la validation, gardée ensuite, effacée à la réouverture (#220)', async ({
    assert,
  }) => {
    const computed = await seedStep([DISC])
    const manual = await seedStep([])
    const dates = async () => {
      await Promise.all([computed.refresh(), manual.refresh()])
      return [computed.completedAt, manual.completedAt].map((date) => date?.toISO() ?? null)
    }
    const setManually = (completed: boolean) =>
      db.transaction((trx) => service.setManually(manual, completed, trx))
    assert.deepEqual(await dates(), [null, null])

    const result = await seedResult(DISC)
    await recompute(DISC)
    await setManually(true)
    const validated = await dates()
    assert.notInclude(validated, null)

    // Étape modifiée, exercice refait, « Valider » rejoué : même date.
    await computed.merge({ title: 'Corrigé' }).save()
    await recompute(DISC)
    await setManually(true)
    assert.deepEqual(await dates(), validated)

    await result.delete()
    await recompute(DISC)
    await setManually(false)
    assert.deepEqual(await dates(), [null, null])
  })

  test('étape sans exercice : la validation manuelle résiste au recalcul', async ({ assert }) => {
    const step = await seedStep([], { completed: true })

    await recompute(MOTIVATION)
    await db.transaction((trx) => service.recomputeAfterExercisesChange(step, false, trx))

    assert.isTrue(await isCompleted(step))
  })

  test('étape validée à la main qui reçoit un exercice : repasse au calcul', async ({ assert }) => {
    const step = await seedStep([DISC], { completed: true })

    await db.transaction((trx) => service.recomputeAfterExercisesChange(step, false, trx))

    assert.isFalse(await isCompleted(step))
  })

  test('étape qui perd son dernier exercice : à faire', async ({ assert }) => {
    const step = await seedStep([], { completed: true })

    await db.transaction((trx) => service.recomputeAfterExercisesChange(step, true, trx))

    assert.isFalse(await isCompleted(step))
  })

  test('setManually : étape sans exercice seulement', async ({ assert }) => {
    const free = await seedStep([])
    const computed = await seedStep([DISC])

    await db.transaction((trx) => service.setManually(free, true, trx))
    assert.isTrue(await isCompleted(free))
    await db.transaction((trx) => service.setManually(free, false, trx))
    assert.isFalse(await isCompleted(free))

    await assert.rejects(
      () => db.transaction((trx) => service.setManually(computed, true, trx)),
      SupportPlanStepCompletionComputedError
    )
    assert.isFalse(await isCompleted(computed))
  })
})
