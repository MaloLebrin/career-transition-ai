import { EmployeeFactory } from '#database/factories/employee_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { OrganizationNotEmptyError } from '#exceptions/organization_errors'
import EmployeeSynthesis from '#models/employee_synthesis'
import Organization from '#models/organization'
import SupportPlanStep from '#models/support_plan_step'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { SuperAdminOrganizationsService } from '#services/super_admin_organizations_service'
import { SupportPlanStepsService } from '#services/support_plan_steps_service'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { createAdvisor, createEmployeeFor, createOrganization } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { setTimeout as wait } from 'node:timers/promises'

/**
 * Courses sur les écritures sorties des contrôleurs (#181).
 *
 * Suite `functional` : pas de transaction globale, chaque appel prend sa propre
 * connexion — les verrous et index uniques jouent réellement entre les deux.
 */
const silentNotifications = { stepUnlocked: async () => {}, appointmentScheduled: async () => {} }

test.group('Concurrence — rendez-vous du plan (#181)', (group) => {
  group.each.setup(() => truncateDb())

  test('deux modifications simultanées des exercices d’un RDV réussissent toutes deux', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const step = await SupportPlanStepFactory.merge({ employeeId: employee.id }).create()
    const service = new SupportPlanStepsService(silentNotifications as any)
    const exercises = [EXERCICE_RESULTS_TYPES.VALUES, EXERCICE_RESULTS_TYPES.DISC]

    // Sans verrou sur l'étape, la seconde insertion heurtait l'index unique (500).
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        service.update(advisor, employee.id, step.id, { associatedExercises: exercises })
      )
    )

    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled']
    )
    const rows = await SupportPlanStepExercise.query()
      .where('supportPlanStepId', step.id)
      .orderBy('sortOrder')
    assert.deepEqual(
      rows.map((r) => r.exerciseType),
      exercises
    )
  })
})

test.group('Concurrence — numérotation du plan (#219)', (group) => {
  group.each.setup(() => truncateDb())

  test('créations et suppression simultanées : ni trou ni doublon', async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const steps = await SupportPlanStepFactory.merge(
      [0, 1, 2].map((sortOrder) => ({ employeeId: employee.id, sortOrder }))
    ).createMany(3)
    const service = new SupportPlanStepsService(silentNotifications as any)

    await Promise.all([
      service.create(advisor, employee.id, {}),
      service.destroy(advisor, employee.id, steps[0].id),
      service.create(advisor, employee.id, {}),
    ])

    const plan = await SupportPlanStep.query().where('employeeId', employee.id).orderBy('sortOrder')
    assert.deepEqual(
      plan.map((step) => step.sortOrder),
      [0, 1, 2, 3]
    )
  })
})

test.group('Concurrence — partage de la synthèse (#181)', (group) => {
  group.each.setup(() => truncateDb())

  test('deux partages simultanés : une seule ligne, une seule notification', async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const service = new EmployeeSynthesisService()

    const results = await Promise.all([
      service.share(employee, advisor),
      service.share(employee, advisor),
      service.share(employee, advisor),
    ])

    assert.deepEqual(
      results.filter(Boolean),
      [true],
      'un seul appel voit la transition brouillon → partagée'
    )
    assert.lengthOf(await EmployeeSynthesis.query().where('employeeId', employee.id), 1)
  })
})

test.group('Concurrence — suppression d’organisation (#181)', (group) => {
  group.each.setup(() => truncateDb())

  test('un candidat inséré pendant la suppression donne 409, jamais une 500', async ({
    assert,
  }) => {
    const org = await createOrganization()
    const service = new SuperAdminOrganizationsService({} as any)

    // Insertion non validée : invisible au compte de la suppression, mais sa clé
    // étrangère bloque le DELETE jusqu'au commit, qui le fait échouer (23503).
    const trx = await db.transaction()
    await EmployeeFactory.client(trx)
      .merge({ organizationId: org.id, userId: null, advisorId: null })
      .create()

    const deletion = service.destroy(org.id).then(
      () => null,
      (error: unknown) => error
    )
    await wait(300)
    await trx.commit()

    assert.instanceOf(await deletion, OrganizationNotEmptyError)
    assert.isNotNull(await Organization.find(org.id))
  })
})
