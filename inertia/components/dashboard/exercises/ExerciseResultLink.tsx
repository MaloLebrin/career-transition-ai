import { candidateExerciseResultPath } from '#shared/helpers/exercises'
import AppLink from '~/components/ui/AppLink'

interface ExerciseResultLinkProps {
  /** Slug ou type stocké : la page attend le slug. */
  type: string
  /** Nom de l'exercice, lu par les lecteurs d'écran après « Voir le résultat ». */
  title: string
  className?: string
}

/** Lien du candidat vers le résultat d'un exercice terminé (#236). */
export function ExerciseResultLink({ type, title, className = '' }: ExerciseResultLinkProps) {
  return (
    <AppLink
      href={candidateExerciseResultPath(type)}
      className={`text-sm font-semibold text-accent underline-offset-4 hover:underline ${className}`}
    >
      Voir le résultat
      <span className="sr-only"> : {title}</span>
    </AppLink>
  )
}
