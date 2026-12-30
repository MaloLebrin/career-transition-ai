import { test } from '@japa/runner'
import { updateEmployeeValidator } from '#validators/employee/employee_update_validator'

test.group('updateEmployeeValidator', () => {
  test('accepts empty object (all optional)', async ({ assert }) => {
    const result = await updateEmployeeValidator.validate({})
    assert.deepEqual(result, {})
  })

  test('accepts advisorNotes only', async ({ assert }) => {
    const payload = { advisorNotes: "Notes d'accompagnement." }
    const result = await updateEmployeeValidator.validate(payload)
    assert.equal(result.advisorNotes, payload.advisorNotes)
  })

  test('accepts multiple optional fields', async ({ assert }) => {
    const payload = {
      advisorNotes: 'Notes',
      name: 'Nouveau Nom',
      currentRole: 'Lead',
      targetRole: 'Manager',
      summary: 'Résumé',
    }
    const result = await updateEmployeeValidator.validate(payload)
    assert.equal(result.advisorNotes, payload.advisorNotes)
    assert.equal(result.name, payload.name)
    assert.equal(result.currentRole, payload.currentRole)
    assert.equal(result.targetRole, payload.targetRole)
    assert.equal(result.summary, payload.summary)
  })

  test('écarte le statut, l’onboarding et le rendez-vous (#214)', async ({ assert }) => {
    const result = await updateEmployeeValidator.validate({
      name: 'Nouveau Nom',
      status: 'active',
      onboarded: true,
      nextAppointment: '2027-01-15',
    } as any)
    assert.deepEqual(result, { name: 'Nouveau Nom' })
  })
})
