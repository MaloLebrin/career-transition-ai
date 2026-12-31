import { appointmentStatusValues } from '#shared/constants/appointment'
import { appointmentStatusValidator } from '#validators/support_plan_step/appointment_status_validator'
import { test } from '@japa/runner'

test.group('appointmentStatusValidator (#237)', () => {
  test('accepte chaque statut connu', async ({ assert }) => {
    for (const status of appointmentStatusValues) {
      assert.deepEqual(await appointmentStatusValidator.validate({ status }), { status })
    }
  })

  test('rejette un statut absent ou inconnu', async ({ assert }) => {
    await assert.rejects(() => appointmentStatusValidator.validate({}))
    await assert.rejects(() => appointmentStatusValidator.validate({ status: 'done' }))
  })
})
