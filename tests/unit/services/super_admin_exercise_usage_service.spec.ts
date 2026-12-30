import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { EmployeeFactory } from '#database/factories/employee_factory'
import type Organization from '#models/organization'
import { SuperAdminExerciseUsageService } from '#services/super_admin_exercise_usage_service'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { createOrganization, createPlatformOrganization } from '#tests/support/actors'
import { DateTime } from 'luxon'

/** Unit — usage des exercices du super admin (#181, sorti de `SuperAdminController`). */
const service = new SuperAdminExerciseUsageService()
const period = { from: '2026-11-01', to: '2026-11-30', organizationId: null }

async function completed(
  organization: Organization,
  type: string,
  date: string,
  status = 'completed'
) {
  const employee = await EmployeeFactory.merge({
    organizationId: organization.id,
    userId: null,
    advisorId: null,
  }).create()
  await ExerciseResultFactory.merge({
    employeeId: employee.id,
    type: type as any,
    status: status as any,
    date: DateTime.fromISO(date),
  }).create()
}

test.group('SuperAdminExerciseUsageService', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(async () => {
    await createPlatformOrganization()
  })

  test('byOrganization : exercices terminés de la période, par type, triés par nom', async ({
    assert,
  }) => {
    const beta = await createOrganization()
    beta.name = 'Beta'
    await beta.save()
    const alpha = await createOrganization()
    alpha.name = 'Alpha'
    await alpha.save()
    await completed(beta, EXERCICE_RESULTS_TYPES.DISC, '2026-11-10')
    await completed(alpha, EXERCICE_RESULTS_TYPES.DISC, '2026-11-10')
    await completed(alpha, EXERCICE_RESULTS_TYPES.DISC, '2026-11-12')
    await completed(alpha, EXERCICE_RESULTS_TYPES.VALUES, '2026-11-12')
    // Hors période et brouillon : ignorés.
    await completed(alpha, EXERCICE_RESULTS_TYPES.VALUES, '2026-10-01')
    await completed(alpha, EXERCICE_RESULTS_TYPES.VALUES, '2026-11-12', 'draft')

    const usage = await service.byOrganization(period)
    const mine = usage.filter((org) => [alpha.id, beta.id].includes(org.id))

    assert.deepEqual(mine, [
      {
        id: alpha.id,
        name: 'Alpha',
        totalsByType: { [EXERCICE_RESULTS_TYPES.DISC]: 2, [EXERCICE_RESULTS_TYPES.VALUES]: 1 },
        totalExercises: 3,
      },
      {
        id: beta.id,
        name: 'Beta',
        totalsByType: { [EXERCICE_RESULTS_TYPES.DISC]: 1 },
        totalExercises: 1,
      },
    ])
  })

  test('rows : filtre par organisation', async ({ assert }) => {
    const alpha = await createOrganization()
    const beta = await createOrganization()
    await completed(alpha, EXERCICE_RESULTS_TYPES.DISC, '2026-11-10')
    await completed(beta, EXERCICE_RESULTS_TYPES.DISC, '2026-11-10')

    const rows = await service.rows({ ...period, organizationId: alpha.id })

    assert.deepEqual(rows, [
      {
        organizationId: alpha.id,
        organizationName: alpha.name,
        type: EXERCICE_RESULTS_TYPES.DISC,
        total: 1,
      },
    ])
  })

  test('organizationOptions : organisations clientes, id et nom, sans la plateforme (#220)', async ({
    assert,
  }) => {
    const org = await createOrganization()
    const platform = await createPlatformOrganization()

    const options = await service.organizationOptions()

    assert.deepInclude(options, { id: org.id, name: org.name })
    assert.notInclude(
      options.map(({ id }) => id),
      platform.id
    )
  })

  test('plateforme exclue du tableau et du CSV, même filtrée par son identifiant (#220)', async ({
    assert,
  }) => {
    const client = await createOrganization()
    const platform = await createPlatformOrganization()
    await completed(client, EXERCICE_RESULTS_TYPES.DISC, '2026-11-10')
    await completed(platform, EXERCICE_RESULTS_TYPES.DISC, '2026-11-10')

    const usage = await service.byOrganization(period)
    const rows = await service.rows(period)

    const ids = [...usage.map(({ id }) => id), ...rows.map((row) => row.organizationId)]
    assert.include(ids, client.id)
    assert.notInclude(ids, platform.id)
    assert.isEmpty(await service.rows({ ...period, organizationId: platform.id }))
  })

  test('toCsv : en-tête et noms échappés', ({ assert }) => {
    const csv = service.toCsv([
      { organizationId: 3, organizationName: 'Cabinet "Nord"', type: 'disc', total: 2 },
    ])

    assert.equal(csv, 'organization_id,organization_name,type,count\n3,"Cabinet ""Nord""",disc,2')
  })
})
