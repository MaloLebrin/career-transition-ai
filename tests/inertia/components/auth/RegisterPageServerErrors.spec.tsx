import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import RegisterPage from '~/components/auth/RegisterPage'
import { resetInertiaMock, routerSpies, setInertiaOutcome } from '../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

function submitValidForm(flashError: string | null = null) {
  render(<RegisterPage onGoToLogin={vi.fn()} error={flashError} />)
  const fill = (placeholder: RegExp, value: string) =>
    fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } })
  fill(/Cabinet Horizon/, 'Cabinet Essai')
  fill(/Jean Dupont/, 'Camille Martin')
  fill(/votre@email/, 'camille@example.com')
  fill(/••••/, 'secret-123')
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }))
}

// Non-régression #226 : sans `onError`, un refus du serveur ne montrait rien.
describe('RegisterPage — erreurs du serveur', () => {
  beforeEach(() => resetInertiaMock())

  test('affichées sous leur champ, focus sur le premier, saisie conservée', () => {
    setInertiaOutcome({
      errors: { password: 'Mot de passe refusé.', email: 'Cette adresse e-mail n’est pas valide.' },
    })
    submitValidForm()

    expect(routerSpies.post).toHaveBeenCalledOnce()
    const email = screen.getByPlaceholderText(/votre@email/)
    expect(email).toHaveAccessibleDescription('Cette adresse e-mail n’est pas valide.')
    expect(email).toHaveFocus()
    expect(email).toHaveValue('camille@example.com')
    expect(screen.getByText('Mot de passe refusé.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Créer mon compte/ })).toBeEnabled()
  })

  test.each([
    ['rateLimit', 'Trop de tentatives. Réessayez dans une minute.'],
    ['role', 'Ce type de compte n’est pas proposé.'],
  ])('erreur sans champ (%s) : affichée en tête du formulaire', (key, message) => {
    setInertiaOutcome({ errors: { [key]: message } })
    submitValidForm()

    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })

  test('adresse déjà prise : une seule fois, sous le champ, même si elle arrive aussi en flash', () => {
    const message = 'Cet email est déjà utilisé.'
    setInertiaOutcome({ errors: { email: message } })
    submitValidForm(message)

    expect(screen.getAllByText(message)).toHaveLength(1)
    expect(screen.getByPlaceholderText(/votre@email/)).toHaveAccessibleDescription(message)
  })
})
