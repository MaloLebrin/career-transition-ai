import { EducationFactory } from '#database/factories/education_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { ExperienceFactory } from '#database/factories/experience_factory'
import { SkillFactory } from '#database/factories/skill_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import EmployeeSkill from '#models/employee_skill'
import Organization from '#models/organization'
import { EmployeeDetailsService } from '#services/employee_details_service'
import { createAdvisor, createCandidate, createEmployeeFor } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

async function fillSheet(employee: Employee) {
  const skill = await SkillFactory.merge({ organizationId: null }).create()
  await EmployeeSkill.create({ employeeId: employee.id, skillId: skill.id, level: 4 })
  await ExperienceFactory.merge({ employeeId: employee.id }).create()
  await EducationFactory.merge({ employeeId: employee.id }).create()
  await ExerciseResultFactory.merge({ employeeId: employee.id }).create()
  await SupportPlanStepFactory.merge({ employeeId: employee.id }).create()
}

const loaded = (employee: Employee) => Object.keys(employee.$preloaded).sort()

const CAREER = ['educations', 'exerciseResults', 'experiences', 'skills']
const FULL = [...CAREER, 'supportPlanSteps'].sort()

test.group('EmployeeDetailsService (#245)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('chaque lecture ne charge que ses relations', async ({ assert }) => {
    const service = new EmployeeDetailsService()
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    await fillSheet(employee)

    const full = await service.forTeam(advisor, employee.id)
    assert.deepEqual(loaded(full), FULL)
    assert.equal(full.skills[0].$extras.pivot_level, 4)
    assert.deepEqual(loaded(full.supportPlanSteps[0]), ['exercises'])

    const dossier = await service.forDossier(advisor, employee.id)
    assert.deepEqual(loaded(dossier!), CAREER)

    const results = await service.withExerciseResults(advisor, employee.id)
    assert.deepEqual(loaded(results), ['exerciseResults'])
    assert.lengthOf(results.exerciseResults, 1)
  })

  test('candidat d’un collègue ou d’un autre cabinet : introuvable', async ({ assert }) => {
    const service = new EmployeeDetailsService()
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const colleague = await createAdvisor(await Organization.findOrFail(advisor.organizationId))

    for (const user of [colleague, await createAdvisor()]) {
      await assert.rejects(() => service.forTeam(user, employee.id), /Row not found/)
      await assert.rejects(() => service.withExerciseResults(user, employee.id), /Row not found/)
      assert.isNull(await service.forDossier(user, employee.id))
    }
  })

  test('forOwnProfile : la fiche du compte connecté', async ({ assert }) => {
    const { user, employee } = await createCandidate()
    await createCandidate()

    const own = await new EmployeeDetailsService().forOwnProfile(user)
    assert.equal(own.id, employee.id)
    assert.deepEqual(loaded(own), FULL)
  })
})
