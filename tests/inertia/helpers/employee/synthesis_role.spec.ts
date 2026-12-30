import { describe, expect, test } from 'vitest'
import { synthesisRoleText } from '#shared/helpers/employee/synthesis_role'

describe('synthesisRoleText', () => {
  test('relie poste actuel et poste visé ; poste actuel seul sans cible', () => {
    expect(synthesisRoleText({ currentRole: 'Comptable', targetRole: ' Formateur ' })).toBe(
      'Comptable › Formateur'
    )
    expect(synthesisRoleText({ currentRole: 'Comptable', targetRole: ' ' })).toBe('Comptable')
    expect(synthesisRoleText({ currentRole: 'Comptable' })).toBe('Comptable')
  })
})
