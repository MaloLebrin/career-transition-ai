import { beforeEach, describe, test, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { PASSWORD_HINT } from '#shared/constants/password'
import RegisterPage from '../../../../inertia/components/auth/RegisterPage'
import { resetInertiaMock, routerSpies } from '../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

const defaultProps = {
  csrfToken: 'test-csrf-token',
  onGoToLogin: vi.fn(),
  error: null as string | null,
}

function fillForm(password: string) {
  fireEvent.change(screen.getByPlaceholderText(/Cabinet Horizon Paris/), {
    target: { value: 'Mon Cabinet' },
  })
  fireEvent.change(screen.getByPlaceholderText(/Jean Dupont/), { target: { value: 'Jean Dupont' } })
  fireEvent.change(screen.getByPlaceholderText(/votre@email/), {
    target: { value: 'user@example.com' },
  })
  fireEvent.change(screen.getByPlaceholderText(/••••••••/), { target: { value: password } })
}

describe('RegisterPage', () => {
  beforeEach(() => resetInertiaMock())

  test('CGU : case obligatoire, liens vers les textes, acceptation envoyée (#227)', async () => {
    render(<RegisterPage {...defaultProps} />)
    expect(
      screen.getByRole('link', { name: /conditions générales d’utilisation/ })
    ).toHaveAttribute('href', '/cgu')
    fillForm('motdepasse')

    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }))
    expect(await screen.findByText(/Acceptez les conditions d’utilisation/)).toBeInTheDocument()
    expect(routerSpies.post).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }))
    await waitFor(() => expect(routerSpies.post).toHaveBeenCalledOnce())
    expect(routerSpies.post).toHaveBeenCalledWith(
      '/auth/register',
      expect.objectContaining({ acceptTerms: true }),
      expect.anything()
    )
  })

  test('indique la longueur attendue du mot de passe', () => {
    render(<RegisterPage {...defaultProps} />)
    expect(screen.getByText(PASSWORD_HINT)).toBeInTheDocument()
  })

  test('renders register form with title and fields', () => {
    render(<RegisterPage {...defaultProps} />)

    expect(screen.getAllByText('Création de compte cabinet')[0]).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Cabinet Horizon Paris/)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Jean Dupont/)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/votre@email/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Créer mon compte/ })).toBeInTheDocument()
  })

  test('renvoie vers l’inscription particulier seulement quand elle est ouverte', () => {
    const { unmount } = render(<RegisterPage {...defaultProps} candidateRegistrationEnabled />)
    expect(screen.getByRole('link', { name: 'Créer mon compte' })).toHaveAttribute(
      'href',
      '/inscription'
    )
    unmount()

    render(<RegisterPage {...defaultProps} />)
    expect(screen.queryByRole('link', { name: 'Créer mon compte' })).not.toBeInTheDocument()
  })

  test('displays error when error prop is set', () => {
    render(<RegisterPage {...defaultProps} error="Cet email est déjà utilisé" />)
    expect(screen.getByText(/Cet email est déjà utilisé/)).toBeInTheDocument()
  })

  test('calls onGoToLogin when "Se connecter" is clicked', () => {
    render(<RegisterPage {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /^Se connecter$/ }))
    expect(defaultProps.onGoToLogin).toHaveBeenCalledTimes(1)
  })

  test('shows validation errors and does not call register when name is empty', async () => {
    render(<RegisterPage {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText(/Cabinet Horizon Paris/), {
      target: { value: 'Mon Cabinet' },
    })
    fireEvent.change(screen.getByPlaceholderText(/votre@email/), {
      target: { value: 'user@example.com' },
    })
    fireEvent.change(screen.getByPlaceholderText(/••••••••/), {
      target: { value: 'password1' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }))

    await waitFor(() => {
      expect(screen.getByText(/Le nom est requis/)).toBeInTheDocument()
    })
  })

  test('shows validation error when email is invalid', async () => {
    render(<RegisterPage {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText(/Cabinet Horizon Paris/), {
      target: { value: 'Mon Cabinet' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Jean Dupont/), {
      target: { value: 'Jean Dupont' },
    })
    fireEvent.change(screen.getByPlaceholderText(/votre@email/), {
      target: { value: 'bad-email' },
    })
    fireEvent.change(screen.getByPlaceholderText(/••••••••/), {
      target: { value: 'password1' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }))

    await waitFor(() => {
      expect(
        screen.getByText((content) => content.includes('pas valide') && content.includes('email'))
      ).toBeInTheDocument()
    })
  })

  test('shows validation error when password is too short', async () => {
    render(<RegisterPage {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText(/Cabinet Horizon Paris/), {
      target: { value: 'Mon Cabinet' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Jean Dupont/), {
      target: { value: 'Jean Dupont' },
    })
    fireEvent.change(screen.getByPlaceholderText(/votre@email/), {
      target: { value: 'user@example.com' },
    })
    fireEvent.change(screen.getByPlaceholderText(/••••••••/), {
      target: { value: 'abcdefg' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Créer mon compte/ }))

    await waitFor(() => {
      expect(screen.getByText(/Le mot de passe doit contenir au moins 8/)).toBeInTheDocument()
    })
  })

  test('uses PublicLayout with back to landing', () => {
    render(<RegisterPage {...defaultProps} />)
    expect(screen.getByText(/Retour à l'accueil/)).toBeInTheDocument()
  })
})
