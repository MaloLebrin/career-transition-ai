import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { repairSupportPlanSteps } from '#database/migrations/1791000001810_renumber_support_plan_steps'
import SupportPlanStep from '#models/support_plan_step'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import { createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

test.group("Migration des plans d'accompagnement existants (#219)", (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('renumérote chaque plan sans trou ni doublon, `updated_at` conservé', async ({ assert }) => {
    const first = await createCandidate()
    const second = await createCandidate()
    const seed = (employeeId: number, orders: number[]) =>
      SupportPlanStepFactory.merge(
        orders.map((sortOrder) => ({ employeeId, sortOrder }))
      ).createMany(orders.length)
    const holes = await seed(first.employee.id, [0, 2, 2, 7])
    const other = await seed(second.employee.id, [3])
    const ids = [...holes, ...other].map(({ id }) => id)
    await db
      .from('support_plan_steps')
      .whereIn('id', ids)
      .update({ updated_at: '2020-01-01T00:00:00Z' })

    await repairSupportPlanSteps(db.connection())

    const steps = await SupportPlanStep.query().whereIn('id', ids).orderBy('id')
    assert.deepEqual(
      steps.map((step) => step.sortOrder),
      [0, 1, 2, 3, 0]
    )
    assert.isTrue(steps.every((step) => step.updatedAt.toUTC().year === 2020))
  })

  test('aligne la validation des étapes avec exercices, garde les autres', async ({ assert }) => {
    const { employee } = await createCandidate()
    const { DISC, VALUES } = EXERCICE_RESULTS_TYPES
    await ExerciseResultFactory.merge({ employeeId: employee.id, type: DISC }).create()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: VALUES,
      status: exerciceResultStatusValues.DRAFT,
    }).create()
    const seed = async (completed: boolean, types: Array<typeof DISC | typeof VALUES>) => {
      const step = await SupportPlanStepFactory.merge({
        employeeId: employee.id,
        completed,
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
    const steps = [
      await seed(true, [DISC, VALUES]),
      await seed(false, [DISC]),
      await seed(true, []),
    ]

    await repairSupportPlanSteps(db.connection())

    await Promise.all(steps.map((step) => step.refresh()))
    assert.deepEqual(
      steps.map((step) => step.completed),
      [false, true, true]
    )
  })
})
