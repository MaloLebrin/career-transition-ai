import Button from '../ui/Button'
import Card from '../ui/Card'

export interface ErrorFallbackCardProps {
  /** Remet la zone à zéro et la rend de nouveau, sans recharger la page. */
  onRetry: () => void
}

/**
 * Repli d'une zone de page cassée (#178) : affiché dans le layout, l'en-tête
 * et le menu restent utilisables pour aller ailleurs.
 */
export function ErrorFallbackCard({ onRetry }: ErrorFallbackCardProps) {
  return (
    <div role="alert" className="mx-auto w-full max-w-xl py-10">
      <Card padding="md" className="space-y-4 text-center">
        <h2 className="text-xl font-bold text-ink">Cette page n’a pas pu s’afficher</h2>
        <p className="text-base text-muted">
          Une erreur est survenue. Réessayez, ou utilisez le menu pour aller sur une autre page ;
          l’erreur a été signalée à notre équipe.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="primary" onClick={onRetry}>
            Réessayer
          </Button>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Recharger la page
          </Button>
        </div>
      </Card>
    </div>
  )
}
