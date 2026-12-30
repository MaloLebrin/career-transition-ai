import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import InvalidToken from '~/pages/onboarding/InvalidToken'
import { resetInertiaMock } from '../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

describe('InvalidToken (onboarding)', () => {
  beforeEach(() => resetInertiaMock())

  function expectActions() {
    expect(screen.getByRole('link', { name: 'Mot de passe oublié' })).toHaveAttribute(
      'href',
      '/auth/forgot-password'
    )
    expect(screen.getByRole('link', { name: 'Aller à la connexion' })).toHaveAttribute(
      'href',
      '/auth/login'
    )
  }

  test('lien inconnu : texte neutre, valable pour un candidat comme pour un conseiller', () => {
    render(<InvalidToken audience={null} />)

    expect(screen.getByRole('heading', { name: 'Lien invalide' })).toBeInTheDocument()
    expect(screen.getByText(/contactez la personne qui vous a invité/)).toBeInTheDocument()
    expect(screen.queryByText(/votre conseiller/)).not.toBeInTheDocument()
    expectActions()
  })

  test('candidat, lien expiré : renvoie vers son conseiller', () => {
    render(<InvalidToken expired audience="candidate" />)

    expect(screen.getByRole('heading', { name: 'Lien expiré' })).toBeInTheDocument()
    expect(screen.getByText(/contactez votre conseiller/)).toBeInTheDocument()
    expectActions()
  })

  test('conseiller invité, lien expiré : renvoie vers l’administrateur, jamais vers « votre conseiller »', () => {
    render(<InvalidToken expired audience="team" />)

    expect(screen.getByText(/contactez l’administrateur de votre organisation/)).toBeInTheDocument()
    expect(screen.queryByText(/votre conseiller/)).not.toBeInTheDocument()
    expectActions()
  })

  test('lien déjà utilisé ou remplacé : le dit', () => {
    render(<InvalidToken expired={false} audience="team" />)

    expect(screen.getByText(/a déjà servi, ou un lien plus récent/)).toBeInTheDocument()
  })
})
