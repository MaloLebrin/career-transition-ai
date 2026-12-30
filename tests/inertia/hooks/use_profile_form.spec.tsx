import { act, renderHook } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { useProfileForm } from '../../../inertia/hooks/use_profile_form'
import type { Employee } from '../../../inertia/types/employee'

function makeProfile(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 1,
    organizationId: 2,
    name: 'Camille Martin',
    email: 'camille@example.com',
    currentRole: 'Comptable',
    targetRole: undefined,
    summary: undefined,
    skills: [{ name: 'Excel', level: 4 }],
    experiences: [],
    educations: [],
    status: 'active',
    onboarded: true,
    exercises: [],
    plan: [],
    ...overrides,
  } as unknown as Employee
}

describe('useProfileForm', () => {
  test('valeurs initiales : champs absents remplacés par des valeurs vides', () => {
    const { result } = renderHook(() =>
      useProfileForm(makeProfile({ skills: undefined, experiences: undefined } as never))
    )
    expect(result.current.values).toEqual({
      organizationId: 2,
      name: 'Camille Martin',
      email: 'camille@example.com',
      currentRole: 'Comptable',
      targetRole: '',
      skills: [],
      summary: '',
      experiences: [],
      educations: [],
    })
  })

  test('infos : applique un patch partiel', () => {
    const { result } = renderHook(() => useProfileForm(makeProfile()))
    act(() => result.current.patchInfo({ targetRole: 'Data analyst' }))
    expect(result.current.values.targetRole).toBe('Data analyst')
    expect(result.current.values.name).toBe('Camille Martin')
  })

  test('CV extrait : remplace les champs fournis, garde les autres', () => {
    const { result } = renderHook(() => useProfileForm(makeProfile()))
    act(() =>
      result.current.applyExtractedCv({
        name: '',
        currentRole: 'Analyste',
        suggestedTargetRole: 'Data scientist',
      } as never)
    )
    expect(result.current.values).toMatchObject({
      name: 'Camille Martin',
      currentRole: 'Analyste',
      targetRole: 'Data scientist',
      skills: [{ name: 'Excel', level: 4 }],
    })
  })

  test('compétences : ajout, refus du vide et du doublon (casse et espaces ignorés), niveau, retrait', () => {
    const { result } = renderHook(() => useProfileForm(makeProfile()))

    let outcome = ''
    act(() => {
      outcome = result.current.addSkill({ name: '  ', level: 3 })
    })
    expect(outcome).toBe('empty')
    act(() => {
      outcome = result.current.addSkill({ name: ' EXCEL ', level: 2 })
    })
    expect(outcome).toBe('duplicate')
    act(() => {
      outcome = result.current.addSkill({ name: 'SQL', level: 2 })
    })
    expect(outcome).toBe('added')

    act(() => result.current.updateSkillLevel('SQL', 5))
    act(() => result.current.removeSkill('Excel'))
    expect(result.current.values.skills).toEqual([{ name: 'SQL', level: 5 }])
  })

  test('parcours : ajout en tête, mise à jour d’un champ, retrait', () => {
    const { result } = renderHook(() => useProfileForm(makeProfile()))

    act(() => result.current.addItem('experiences'))
    act(() => result.current.addItem('educations'))
    const [experience] = result.current.values.experiences
    const [education] = result.current.values.educations
    expect(experience).toMatchObject({ title: '', company: '', type: 'CDI', isCurrent: false })
    expect(education).toMatchObject({ degree: '', school: '', isCurrent: false })

    act(() => result.current.updateItem('experiences', experience.id, 'title', 'Analyste'))
    expect(result.current.values.experiences[0].title).toBe('Analyste')

    act(() => result.current.removeItem('educations', education.id))
    expect(result.current.values.educations).toEqual([])
  })
})
