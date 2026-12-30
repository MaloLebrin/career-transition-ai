import { act, renderHook } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { useProfileReview } from '../../../inertia/hooks/use_profile_review'

const NO_ERRORS = {}
const valid = {
  name: 'Camille Martin',
  currentRole: '',
  targetRole: '',
  summary: '',
  experiences: [],
  educations: [],
  skills: [],
}
const undated = {
  ...valid,
  experiences: [{ id: 4, title: 'Analyste', company: 'Nordis', startDate: '' } as never],
}
const START = 'experiences.4.startDate'

function setup(overrides: object = {}) {
  const initialProps = {
    values: valid,
    errors: NO_ERRORS as Record<string, string>,
    refusal: null as string | null,
    checkOnOpen: false,
    ...overrides,
  }
  return { initialProps, ...renderHook((props) => useProfileReview(props), { initialProps }) }
}

describe('useProfileReview', () => {
  test('saisie valide : envoi autorisé', () => {
    const { result } = setup()
    let accepted = false
    act(() => {
      accepted = result.current.checkBeforeSubmit()
    })
    expect(accepted).toBe(true)
    expect(result.current.issues).toEqual([])
  })

  test('rien n’est signalé avant l’envoi, puis l’onglet fautif s’ouvre', () => {
    const { result } = setup({ values: undated })
    expect(result.current.errorFor(START)).toBeUndefined()

    let accepted = true
    act(() => {
      accepted = result.current.checkBeforeSubmit()
    })
    expect(accepted).toBe(false)
    expect(result.current.activeTab).toBe('exp')
    expect(result.current.errorFor(START)).toBe('Indiquez la date de début.')
  })

  test('profil issu d’un CV : contrôlé dès l’ouverture', () => {
    const { result } = setup({ values: undated, checkOnOpen: true })
    expect(result.current.errorFor(START)).toBeDefined()
    expect(result.current.activeTab).toBe('info')
  })

  test('erreur du serveur : onglet du champ ouvert, effacée à la correction', () => {
    const { result, rerender, initialProps } = setup()
    act(() => void result.current.checkBeforeSubmit())
    act(() => result.current.setActiveTab('skills'))

    const errors = { summary: 'Trop long.' }
    rerender({ ...initialProps, errors })
    expect(result.current.activeTab).toBe('info')
    expect(result.current.errorFor('summary')).toBe('Trop long.')

    rerender({ ...initialProps, errors, values: { ...valid, summary: 'Court' } })
    expect(result.current.issues).toEqual([])
  })
})
