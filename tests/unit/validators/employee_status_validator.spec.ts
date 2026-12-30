import { employeeStatusValues, EMPLOYEE_TRACKING_STATUSES } from '#shared/constants/employee'
import { updateEmployeeStatusValidator } from '#validators/employee/employee_status_validator'
import { test } from '@japa/runner'

test.group('updateEmployeeStatusValidator (#228)', () => {
  test('n’accepte que les statuts de suivi', async ({ assert }) => {
    const results = await Promise.all(
      [...employeeStatusValues, 'inconnu', undefined].map(async (status) => {
        const [error] = await updateEmployeeStatusValidator.tryValidate({ status } as any)
        return error ? null : status
      })
    )
    assert.sameMembers(
      results.filter((status) => status !== null),
      [...EMPLOYEE_TRACKING_STATUSES]
    )
  })
})
