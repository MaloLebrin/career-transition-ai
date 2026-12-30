import { EmployeeFactory } from '#database/factories/employee_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { backfillCompletedAt } from '#database/migrations/1791000001840_add_completed_at_to_support_plan_steps'
import { moveInvitedEmployeesToOnboarding } from '#database/migrations/1791000001841_set_invited_employees_to_onboarding'
import Employee from '#models/employee'
import type SupportPlanStep from '#models/support_plan_step'
import { EMPLOYEES_STATUS, type EmployeeStatus } from '#shared/constants/employee'
import {
  EXERCICE_RESULTS_TYPES,
  exerciceResultStatusValues,
  type ExerciceResultType,
} from '#shared/constants/exercises'
import { createCandidate, createOrganization } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const { DISC, VALUES } = EXERCICE_RESULTS_TYPES

test.group('Migration : date de validation des étapes (#220)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  /** Étape créée le 1er janvier 2020, modifiée en dernier le 5 mai 2020. */
  async function seed(
    employeeId: number,
    types: ExerciceResultType[],
    fields: Partial<SupportPlanStep> = {}
  ) {
    const step = await SupportPlanStepFactory.merge({
      employeeId,
      completed: true,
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
    await db
      .from('support_plan_steps')
      .where('id', step.id)
      .update({ created_at: '2020-01-01T00:00:00Z', updated_at: '2020-05-05T10:00:00Z' })
    return step
  }

  const seedResult = (
    employeeId: number,
    type: ExerciceResultType,
    date: string,
    status?: string
  ) =>
    ExerciseResultFactory.merge({
      employeeId,
      type,
      date: DateTime.fromISO(date),
      status: (status ?? exerciceResultStatusValues.COMPLETED) as any,
    }).create()

  test('dernier exercice terminé, sinon dernière modification ; `updated_at` conservé', async ({
    assert,
  }) => {
    const { employee } = await createCandidate()
    const { employee: other } = await createCandidate()
    await seedResult(employee.id, DISC, '2020-02-10')
    await seedResult(employee.id, VALUES, '2020-03-01')
    await seedResult(other.id, DISC, '2019-06-01')
    const steps = {
      both: await seed(employee.id, [DISC, VALUES]),
      one: await seed(employee.id, [DISC]),
      manual: await seed(employee.id, []),
      olderThanStep: await seed(other.id, [DISC]),
      todo: await seed(employee.id, [], { completed: false }),
      dated: await seed(employee.id, [], { completedAt: DateTime.fromISO('2020-04-04T00:00:00Z') }),
    }

    await backfillCompletedAt(db.connection())

    const dates = await Promise.all(
      Object.entries(steps).map(async ([key, step]) => {
        await step.refresh()
        assert.equal(step.updatedAt.toUTC().toISODate(), '2020-05-05')
        return [key, step.completedAt?.toUTC().toISO() ?? null]
      })
    )
    assert.deepEqual(Object.fromEntries(dates), {
      both: '2020-02-29T23:00:00.000Z', // 1er mars, 0 h à Paris
      one: '2020-02-09T23:00:00.000Z',
      manual: '2020-05-05T10:00:00.000Z',
      olderThanStep: '2020-01-01T00:00:00.000Z',
      todo: null,
      dated: '2020-04-04T00:00:00.000Z',
    })
  })
})

test.group('Migration : fiches invitées en `onboarding` (#220)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('seules les fiches jamais activées encore `active` changent, licences identiques', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const seed = (status: EmployeeStatus, onboarded: boolean) =>
      EmployeeFactory.merge({ organizationId: organization.id, status, onboarded }).create()
    const { ACTIVE, ARCHIVED, COMPLETED, ON_HOLD, ONBOARDING } = EMPLOYEES_STATUS
    const sheets = [
      await seed(ACTIVE, false),
      await seed(ACTIVE, true),
      await seed(ARCHIVED, false),
      await seed(ARCHIVED, true),
      await seed(ON_HOLD, false),
      await seed(COMPLETED, false),
      await seed(ONBOARDING, false),
    ]
    await db
      .from('employees')
      .where('organization_id', organization.id)
      .update({ updated_at: '2020-01-01T00:00:00Z' })
    const licenses = async () => {
      const [{ total }] = await db
        .from('employees')
        .where('organization_id', organization.id)
        .whereNot('status', ARCHIVED)
        .count('* as total')
      return Number(total)
    }
    const before = await licenses()

    await moveInvitedEmployeesToOnboarding(db.connection())

    await Promise.all(sheets.map((sheet) => sheet.refresh()))
    assert.deepEqual(
      sheets.map(({ status }) => status),
      [ONBOARDING, ACTIVE, ARCHIVED, ARCHIVED, ON_HOLD, COMPLETED, ONBOARDING]
    )
    assert.isTrue(sheets.every((sheet) => sheet.updatedAt.toUTC().year === 2020))
    assert.equal(await licenses(), before)
  })

  test('statut par défaut de la base : `onboarding`', async ({ assert }) => {
    const organization = await createOrganization()
    const [{ id }] = await db
      .table('employees')
      .insert({
        organization_id: organization.id,
        name: 'Sans statut',
        email: 'sans-statut@example.test',
        current_role: '',
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('id')

    const sheet = await Employee.findOrFail(id)

    assert.equal(sheet.status, EMPLOYEES_STATUS.ONBOARDING)
    assert.isFalse(sheet.onboarded)
  })
})
