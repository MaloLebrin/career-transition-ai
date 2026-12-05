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

/** Navigation Inertia réussie vers `url`, telle que la publie `@inertiajs/core`. */
function navigate(url: string) {
  act(() => {
    document.dispatchEvent(new CustomEvent('inertia:navigate', { detail: { page: { url } } }))
  })
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    broken.value = true
    window.history.replaceState({}, '', '/dashboard/conseiller?page=1')
    // React journalise l'erreur attendue : on garde la sortie propre.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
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

  describe('variante page (autour de toute l’app)', () => {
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

    // 3ᵉ revue #199 : rerendre `App` le remonterait sur la première page de la session.
    test('ne se remet jamais à zéro : ni « Réessayer », ni navigation', () => {
      render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>
      )
      expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()

      broken.value = false
      navigate('/dashboard/conseiller/employees/12')

      expect(screen.getByRole('alert')).toBeInTheDocument()
      expect(screen.queryByText('Page rétablie')).not.toBeInTheDocument()
    })
  })

  describe('variante section (dans un layout)', () => {
    // Non-régression #178 : l'écran d'erreur restait affiché après une navigation réussie.
    test('une navigation vers un autre chemin remet la boundary à zéro', () => {
      render(
        <ErrorBoundary variant="section">
          <Boom />
        </ErrorBoundary>
      )
      expect(screen.getByRole('alert')).toBeInTheDocument()

      broken.value = false
      navigate('/dashboard/conseiller/employees/12')

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByText('Page rétablie')).toBeInTheDocument()
    })

    // 3ᵉ revue #199 : un rechargement partiel recassait le sous-arbre et renvoyait un rapport.
    test('un rechargement partiel ou un changement de query ne la remet pas à zéro', () => {
      render(
        <ErrorBoundary variant="section">
          <Boom />
        </ErrorBoundary>
      )

      navigate('/dashboard/conseiller?page=2&search=dupont')
      navigate('/dashboard/conseiller?page=1')

      expect(screen.getByRole('alert')).toBeInTheDocument()
      expect(reportClientError).toHaveBeenCalledOnce()
    })

    test('« Réessayer » rerend la zone sans recharger la page', () => {
      render(
        <ErrorBoundary variant="section">
          <Boom />
        </ErrorBoundary>
      )

      broken.value = false
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))

      expect(screen.getByText('Page rétablie')).toBeInTheDocument()
    })

    test('carte inline : le reste du layout reste affiché et utilisable', () => {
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
    })

    test('se désabonne de la navigation une fois démontée', () => {
      const { unmount } = render(
        <ErrorBoundary variant="section">
          <Boom />
        </ErrorBoundary>
      )
      unmount()

      expect(() => navigate('/ailleurs')).not.toThrow()
    })
  })
})
