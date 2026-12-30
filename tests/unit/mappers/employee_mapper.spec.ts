import { exerciceTypeToFront, mapEmployee, mapEmployeeForCandidate } from '#mappers/employee_mapper'
import Education from '#models/education'
import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import Experience from '#models/experience'
import Organization from '#models/organization'
import Skill from '#models/skill'
import SupportPlanStep from '#models/support_plan_step'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('Employee mapper', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  test('maps exercice type enum to front constant', ({ assert }) => {
    assert.equal(exerciceTypeToFront('motivation'), 'MOTIVATION')
    assert.equal(exerciceTypeToFront('values'), 'VALUES')
    assert.equal(exerciceTypeToFront('disc'), 'DISC')
  })

  test('maps employee with relations to EmployeeDto shape', async ({ assert }) => {
    const org = await Organization.create({
      name: 'Mapper Org',
      slug: `mapper-org-${Date.now()}`,
      logoUrl: null,
    })
    const orgId = org.id

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'Jane Doe',
      email: 'jane@example.com',
      currentRole: 'Développeuse',
      targetRole: 'Lead Dev',
      summary: 'Résumé',
      advisorNotes: 'Notes',
      status: 'active',
      onboarded: true,
    })

    await Experience.create({
      employeeId: employee.id,
      title: 'Dev',
      company: 'ACME',
      type: 'cdi',
      startDate: DateTime.fromISO('2020-01-01'),
      endDate: DateTime.fromISO('2021-01-01'),
      isCurrent: false,
      description: 'Expérience',
      sortOrder: 1,
    })

    await Education.create({
      employeeId: employee.id,
      degree: 'Master',
      school: 'ENS',
      startDate: DateTime.fromISO('2015-01-01'),
      endDate: DateTime.fromISO('2018-01-01'),
      isCurrent: false,
      description: 'Formation',
      sortOrder: 1,
    })

    const skill = await Skill.create({
      organizationId: orgId,
      name: 'React',
      slug: null,
      category: null,
    })
    await employee.related('skills').attach({
      [skill.id]: { level: 4 },
    })

    await ExerciseResult.create({
      employeeId: employee.id,
      type: 'motivation',
      status: 'completed',
      date: DateTime.fromISO('2025-01-02'),
      duration: 30,
      progressPercent: 100,
      data: { foo: 'bar' },
      qualitativeAnalysis: 'Analyse',
    })

    const step = await SupportPlanStep.create({
      employeeId: employee.id,
      advisorId: null,
      title: 'Étape 1',
      description: 'Description',
      instructions: null,
      dueDate: DateTime.fromISO('2025-01-15'),
      scheduledAt: null,
      endedAt: null,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      locationOrLink: null,
      completed: false,
      notes: 'Note',
      sortOrder: 1,
      isLocked: false,
    })

    await SupportPlanStepExercise.create({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.MOTIVATION,
      sortOrder: 0,
    })

    const loaded = await Employee.query()
      .where('id', employee.id)
      .preload('experiences')
      .preload('educations')
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))
      .firstOrFail()

    const dto = mapEmployee(loaded)

    assert.equal(dto.id, employee.id)
    assert.equal(dto.organizationId, orgId)
    assert.isUndefined(dto.advisorId)
    assert.equal(dto.name, 'Jane Doe')
    assert.equal(dto.currentRole, 'Développeuse')
    assert.equal(dto.targetRole, 'Lead Dev')
    assert.equal(dto.status, 'active')
    assert.isTrue(dto.onboarded)

    assert.lengthOf(dto.skills, 1)
    assert.equal(dto.skills[0].name, 'React')
    // Le niveau vient du pivot (`$extras.pivot_level`), pas du repli à 3.
    assert.equal(dto.skills[0].level, 4)

    assert.lengthOf(dto.experiences, 1)
    assert.equal(dto.experiences[0].type, 'CDI')

    assert.lengthOf(dto.educations, 1)
    assert.equal(dto.educations[0].degree, 'Master')

    assert.lengthOf(dto.exercises, 1)
    assert.equal(dto.exercises[0].type, 'MOTIVATION')
    assert.notProperty(dto.exercises[0], 'quantitativeScore')
    assert.equal(dto.exercises[0].progressPercent, 100)

    assert.lengthOf(dto.plan, 1)
    assert.deepEqual(dto.plan[0].associatedExercises, ['MOTIVATION'])
  })
})

test.group('mapEmployeeForCandidate', () => {
  function inMemoryEmployee() {
    const employee = new Employee()
    employee.merge({
      id: 1,
      organizationId: 2,
      name: 'Jane',
      email: 'jane@example.com',
      currentRole: 'Dev',
      advisorNotes: 'Note confidentielle',
      status: 'active',
      onboarded: true,
    })
    return employee
  }

  test('mapEmployee garde advisorNotes pour l’équipe', ({ assert }) => {
    assert.equal(mapEmployee(inMemoryEmployee()).advisorNotes, 'Note confidentielle')
  })

  test('la vue candidat ne contient jamais advisorNotes', ({ assert }) => {
    const dto = mapEmployeeForCandidate(inMemoryEmployee())
    assert.notProperty(dto, 'advisorNotes')
    assert.equal(dto.name, 'Jane')
  })

  test('étapes : notes internes gardées pour l’équipe, retirées pour le candidat (#218)', ({
    assert,
  }) => {
    const employee = inMemoryEmployee()
    const step = new SupportPlanStep()
    step.merge({
      id: 9,
      instructions: 'Venez avec vos résultats',
      notes: 'Note interne',
      updatedAt: DateTime.now(),
    })
    employee.$setRelated('supportPlanSteps', [step])

    assert.equal(mapEmployee(employee).plan[0].notes, 'Note interne')
    const { plan } = mapEmployeeForCandidate(employee)
    assert.notProperty(plan[0], 'notes')
    assert.equal(plan[0].instructions, 'Venez avec vos résultats')
  })
})
