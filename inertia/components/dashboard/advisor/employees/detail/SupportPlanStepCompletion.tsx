import Button from '~/components/ui/Button'
import type { SupportPlanStep } from '~/types'

interface SupportPlanStepCompletionProps {
  step: SupportPlanStep
  onToggleCompleted: (step: SupportPlanStep) => void
}

/**
 * Validation manuelle d'une étape sans exercice (#219). Avec des exercices,
 * l'étape est validée par leurs résultats : rien à actionner.
 */
export function SupportPlanStepCompletion({
  step,
  onToggleCompleted,
}: SupportPlanStepCompletionProps) {
  if (step.associatedExercises?.length) return null
  const label = step.completed ? 'Rouvrir' : 'Valider'

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={() => onToggleCompleted(step)}
      aria-label={`${label} le RDV ${(step.sortOrder ?? 0) + 1}`}
    >
      {label}
    </Button>
  )
}
