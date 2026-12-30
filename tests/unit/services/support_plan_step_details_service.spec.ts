import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { SupportPlanStepDetailsService } from '#services/support_plan_step_details_service'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import { createAdvisor, createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

const service = new SupportPlanStepDetailsService()
const notFound = /Row not found/

async function seed(isLocked = false) {
  const advisor = await createAdvisor()
  const organization = await advisor.related('organization').query().firstOrFail()
  const { user, employee } = await createCandidate({ organization, advisor })
  const step = await SupportPlanStepFactory.merge({ employeeId: employee.id, isLocked }).create()
  await SupportPlanStepExerciseFactory.merge([
    { supportPlanStepId: step.id, exerciseType: EXERCICE_RESULTS_TYPES.DISC, sortOrder: 0 },
    { supportPlanStepId: step.id, exerciseType: EXERCICE_RESULTS_TYPES.VALUES, sortOrder: 1 },
  ]).createMany(2)
  const done = await ExerciseResultFactory.merge({
    employeeId: employee.id,
    type: EXERCICE_RESULTS_TYPES.DISC,
  }).create()
  const draft = await ExerciseResultFactory.merge({
    employeeId: employee.id,
    type: EXERCICE_RESULTS_TYPES.VALUES,
    status: exerciceResultStatusValues.DRAFT,
  }).create()
  return { user, employee, advisor, step, done, draft }
}

test.group('SupportPlanStepDetailsService (#219)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('équipe : résultats, brouillon compris, et notes du RDV et des exercices', async ({
    assert,
  }) => {
    const { employee, advisor, step, done, draft } = await seed()
    const note = (links: Record<string, number>) =>
      NoteFactory.merge({
        organizationId: employee.organizationId,
        employeeId: employee.id,
        authorId: advisor.id,
        ...links,
      }).create()
    const kept = [
      await note({ supportPlanStepId: step.id }),
      await note({ exerciseResultId: done.id }),
    ]
    await note({})

    const view = await service.forTeam(advisor, employee.id, step.id)

    assert.sameMembers(
      view.results.map((result) => result.id),
      [done.id, draft.id]
    )
    assert.sameMembers(
      view.notes.map(({ id }) => id),
      kept.map(({ id }) => id)
    )
  })

  test("équipe d'une autre organisation : introuvable", async ({ assert }) => {
    const { employee, step } = await seed()
    const outsider = await createAdvisor()
    await assert.rejects(() => service.forTeam(outsider, employee.id, step.id), notFound)
  })

  test('candidat : résultats terminés seulement', async ({ assert }) => {
    const { user, step, done } = await seed()

    const view = await service.forCandidate(user, step.id)

    assert.deepEqual(
      view.results.map((result) => result.id),
      [done.id]
    )
    assert.notProperty(view, 'notes')
  })

  test('candidat : étape verrouillée ou d’un autre candidat introuvable', async ({ assert }) => {
    const locked = await seed(true)
    const other = await seed()
    await assert.rejects(() => service.forCandidate(locked.user, locked.step.id), notFound)
    await assert.rejects(() => service.forCandidate(locked.user, other.step.id), notFound)
  })
})
