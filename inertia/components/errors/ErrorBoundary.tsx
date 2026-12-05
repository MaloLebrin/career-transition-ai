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

/** Chemin d'une URL (sans query ni fragment) ; `null` si illisible. */
function pathnameOf(url: string): string | null {
  try {
    return new URL(url, window.location.origin).pathname
  } catch {
    return null
  }
}

/**
 * Filet de sécurité des erreurs de rendu React (#27, #178) :
 * - l'erreur est remontée au suivi des erreurs (`reportClientError`, sans PII) ;
 * - un message et des sorties remplacent la page blanche.
 *
 * Rétablissement :
 * - `section` (dans un layout, `App` d'Inertia reste monté) : « Réessayer »
 *   rerend l'arbre, et une navigation vers **un autre chemin** remet la
 *   boundary à zéro. Un rechargement partiel ou un simple changement de query
 *   (`router.reload({ only })`, recherche d'une liste) ne la remet pas à zéro :
 *   il ferait recasser le même sous-arbre et renverrait un rapport.
 * - `page` (autour de `App`) : pas de remise à zéro React. Rerendre remonterait
 *   `App` sur `initialPage` (Inertia n'initialise le routeur qu'une fois) et
 *   afficherait la première page de la session avec des props périmées. Seuls
 *   le rechargement complet et le retour à l'accueil sont proposés.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  private stopListening: (() => void) | null = null

  /** Chemin de la page au moment de l'erreur. */
  private errorPathname: string | null = null

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidMount() {
    if (this.props.variant !== 'section') return
    this.stopListening = router.on('navigate', (event) => {
      const pathname = pathnameOf(event.detail.page.url)
      if (pathname !== null && pathname !== this.errorPathname) this.reset()
    })
  }

  componentWillUnmount() {
    this.stopListening?.()
    this.stopListening = null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.errorPathname = window.location.pathname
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
          message="La page n’a pas pu s’afficher. Rechargez-la ; si le problème persiste, revenez à l’accueil."
        >
          <Button variant="outline" onClick={() => window.location.reload()}>
            Recharger la page
          </Button>
        </ErrorPage>
      </div>
    )
  }
}
