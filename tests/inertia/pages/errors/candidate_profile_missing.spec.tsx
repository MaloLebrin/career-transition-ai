import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import CandidateProfileMissing from '~/pages/errors/candidate_profile_missing'
import { resetInertiaMock, routerSpies } from '../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

describe('errors/candidate_profile_missing (#226)', () => {
  beforeEach(() => resetInertiaMock())

  test('explique que le compte n’a pas de fiche et comment rétablir l’accès', () => {
    render(<CandidateProfileMissing />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Votre fiche candidat est introuvable' })
    ).toBeInTheDocument()
    expect(screen.getByText(/Contactez votre conseiller/)).toBeInTheDocument()
  })

  test('permet de se déconnecter', () => {
    render(<CandidateProfileMissing />)
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }))

    expect(routerSpies.post).toHaveBeenCalledWith('/auth/logout', {}, expect.any(Object))
  })
})
