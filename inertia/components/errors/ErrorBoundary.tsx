import { router } from '@inertiajs/react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportClientError } from '~/services/client_error_reporter'
import Button from '../ui/Button'
import { ErrorFallbackCard } from './ErrorFallbackCard'
import { ErrorPage } from './ErrorPage'

export type ErrorBoundaryVariant = 'page' | 'section'

interface ErrorBoundaryProps {
  children: ReactNode
  /**
   * `page` (défaut) : écran plein, autour de toute l'app (`inertia/app.tsx`).
   * `section` : carte dans un layout, qui garde en-tête et menu (#178).
   */
  variant?: ErrorBoundaryVariant
}

interface ErrorBoundaryState {
  hasError: boolean
}

/**
 * Filet de sécurité des erreurs de rendu React (#27, #178) :
 * - l'erreur est remontée au suivi des erreurs (`reportClientError`, sans PII) ;
 * - un message et des sorties remplacent la page blanche ;
 * - on s'en rétablit : « Réessayer » rerend l'arbre, et toute navigation
 *   Inertia réussie (`router.on('navigate')`) remet la boundary à zéro.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  private stopListening: (() => void) | null = null

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidMount() {
    // Le filet de sécurité ne doit jamais lever lui-même (routeur partiel des tests).
    if (typeof router?.on === 'function') this.stopListening = router.on('navigate', this.reset)
  }

  componentWillUnmount() {
    this.stopListening?.()
    this.stopListening = null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportClientError(error, info.componentStack)
    if (import.meta.env.DEV) console.error('Erreur de rendu', error, info.componentStack)
  }

  reset = () => {
    if (this.state.hasError) this.setState({ hasError: false })
  }

  render() {
    if (!this.state.hasError) return this.props.children

    if (this.props.variant === 'section') return <ErrorFallbackCard onRetry={this.reset} />

    return (
      <div role="alert">
        <ErrorPage
          code={500}
          title="Une erreur est survenue"
          message="La page n’a pas pu s’afficher. Réessayez ou rechargez-la ; si le problème persiste, revenez à l’accueil."
        >
          <Button variant="secondary" onClick={this.reset}>
            Réessayer
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()}>
            Recharger la page
          </Button>
        </ErrorPage>
      </div>
    )
  }
}
