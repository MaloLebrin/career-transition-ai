import { QUALITATIVE_ANALYSIS_STATUSES } from '#shared/constants/exercises'
import type { ExerciseAnalysisView } from '#shared/types/exercise/analysis'
import { router } from '@inertiajs/react'
import { useState } from 'react'
import Button from '~/components/ui/Button'

type Props = {
  analysis?: ExerciseAnalysisView | null
  /** Route qui lance l'analyse (conseiller ou candidat). */
  retryUrl: string
  /** Props Inertia rechargées après le lancement. */
  only: string[]
  /** Conseil affiché quand l'analyse a échoué et ne peut plus être relancée. */
  exhaustedHint?: string
  className?: string
}

/**
 * État de l'analyse IA (#171, #225), côté conseiller et candidat : en cours,
 * indisponible, ou en échec, avec le bouton de lancement quand le serveur
 * l'autorise. Rien quand l'analyse est terminée ou n'a pas été demandée.
 */
export function QualitativeAnalysisStatusNotice({
  analysis,
  retryUrl,
  only,
  exhaustedHint,
  className = '',
}: Props) {
  const [processing, setProcessing] = useState(false)
  if (!analysis) return null

  const { status, canLaunch } = analysis
  if (status === QUALITATIVE_ANALYSIS_STATUSES.PENDING) {
    return (
      <p
        role="status"
        className={`rounded-xl bg-info-soft px-4 py-3 text-sm text-info ${className}`}
      >
        Analyse IA en cours de génération. Elle apparaîtra ici dès qu’elle sera prête.
      </p>
    )
  }

  const failed = status === QUALITATIVE_ANALYSIS_STATUSES.FAILED
  if (!failed && status !== QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE) return null

  const message = failed
    ? 'L’analyse IA n’a pas pu être générée après plusieurs essais.'
    : canLaunch
      ? 'L’analyse IA de cet exercice n’a pas encore été générée.'
      : 'L’analyse IA n’est pas disponible pour le moment.'

  return (
    <div
      role={failed ? 'alert' : 'status'}
      className={`flex flex-col gap-3 rounded-xl px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
        failed ? 'bg-danger-soft text-danger' : 'bg-info-soft text-info'
      } ${className}`}
    >
      <p>
        {message}
        {failed && !canLaunch && exhaustedHint && ` ${exhaustedHint}`}
      </p>
      {canLaunch && (
        <Button
          variant="outline"
          size="sm"
          isLoading={processing}
          disabled={processing}
          onClick={() => {
            router.post(
              retryUrl,
              {},
              {
                preserveScroll: true,
                only,
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
              }
            )
          }}
        >
          {failed ? 'Relancer l’analyse' : 'Lancer l’analyse'}
        </Button>
      )}
    </div>
  )
}
