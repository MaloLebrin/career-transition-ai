import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ErrorBoundary } from '../../../../inertia/components/errors/ErrorBoundary'
import { reportClientError } from '../../../../inertia/services/client_error_reporter'

vi.mock('../../../../inertia/services/client_error_reporter', () => ({
  reportClientError: vi.fn(),
}))

/** Contrôle partagé : la page « casse » tant que `broken.value` est vrai. */
const broken = { value: true }

function Boom() {
  if (broken.value) throw new Error('rendu cassé')
  return <p>Page rétablie</p>
}

/** Navigation Inertia réussie, telle que la publie `@inertiajs/core`. */
function navigate() {
  act(() => {
    document.dispatchEvent(
      new CustomEvent('inertia:navigate', { detail: { page: { url: '/dashboard' } } })
    )
  })
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    broken.value = true
    // React journalise l'erreur attendue : on garde la sortie propre.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(reportClientError).mockClear()
  })

  test('affiche ses enfants tant que rien ne casse', () => {
    render(
      <ErrorBoundary>
        <p>Contenu de la page</p>
      </ErrorBoundary>
    )

    expect(screen.getByText('Contenu de la page')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(reportClientError).not.toHaveBeenCalled()
  })

  test("remplace une page cassée par un message au lieu d'une page blanche", () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Une erreur est survenue' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toHaveAttribute('href', '/')
    expect(screen.queryByText('rendu cassé')).not.toBeInTheDocument()
  })

  test("remonte l'erreur au suivi, avec la pile des composants (#178)", () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )

    expect(reportClientError).toHaveBeenCalledOnce()
    const [error, componentStack] = vi.mocked(reportClientError).mock.calls[0]
    expect((error as Error).message).toBe('rendu cassé')
    expect(componentStack).toContain('Boom')
  })

  test('le bouton recharge la page', () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Recharger la page' }))

    expect(reload).toHaveBeenCalledOnce()
  })

  // Non-régression #178 : l'écran d'erreur restait affiché après une navigation réussie.
  test('une navigation Inertia réussie remet la boundary à zéro', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )
    expect(screen.getByRole('alert')).toBeInTheDocument()

    broken.value = false
    navigate()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Page rétablie')).toBeInTheDocument()
  })

  test('« Réessayer » rerend la page sans la recharger', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )

    broken.value = false
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(screen.getByText('Page rétablie')).toBeInTheDocument()
  })

  test('variante section : carte inline, le reste du layout reste affiché', () => {
    function Shell() {
      const [clicks, setClicks] = useState(0)
      return (
        <>
          <nav>
            <button onClick={() => setClicks(clicks + 1)}>Menu ({clicks})</button>
          </nav>
          <ErrorBoundary variant="section">
            <Boom />
          </ErrorBoundary>
        </>
      )
    }
    render(<Shell />)

    expect(screen.getByRole('alert')).toHaveTextContent('Cette page n’a pas pu s’afficher')
    expect(screen.queryByText('Erreur 500')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Menu (0)' }))
    expect(screen.getByRole('button', { name: 'Menu (1)' })).toBeInTheDocument()

    broken.value = false
    navigate()
    expect(screen.getByText('Page rétablie')).toBeInTheDocument()
  })

  test('se désabonne de la navigation une fois démontée', () => {
    const { unmount } = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )
    unmount()

    expect(() => navigate()).not.toThrow()
  })
})
