import { describe, expect, test } from 'vitest'
import { expertOptions } from '~/helpers/expert_options'

describe('expertOptions', () => {
  test('rôle dans le libellé, charge et compte non activé dans la description', () => {
    const options = expertOptions([
      {
        id: 8,
        name: 'Omar Relais',
        email: 'omar@example.test',
        role: 'expert',
        onboardingCompleted: false,
        disabled: false,
        assignedCandidatesCount: 3,
      },
    ])
    expect(options).toEqual([
      {
        value: '8',
        label: expect.stringMatching(/^Omar Relais — /),
        description: '3 candidat(s) suivi(s) · compte non activé',
      },
    ])
  })
})
