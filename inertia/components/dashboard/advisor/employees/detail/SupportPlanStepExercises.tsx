import { getExerciseTitle } from '#shared/helpers/exercises'
import { requiresPaidPlan } from '#shared/helpers/support_plan'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import AppLink from '~/components/ui/AppLink'
import Badge from '~/components/ui/Badge'
import { EXERCISE_COLORS } from '~/config/exercises'
import type { ExerciseType, SupportPlanStep } from '~/types'

interface SupportPlanStepExercisesProps {
  employeeId: string
  step: SupportPlanStep
  hasResults: boolean
  /** Accès d'un particulier aux exercices, `null` pour un candidat de cabinet (#218). */
  exerciseAccess?: ExerciseAccess | null
}

/** Sans résultat, la vue d'étape reste accessible : on peut y noter le RDV (#219). */
function StepNotesLink({ href }: { href: string }) {
  return (
    <AppLink href={href} className="mt-3 block text-sm font-bold text-accent hover:underline">
      Détail et notes du RDV →
    </AppLink>
  )
}

/** Pied de carte d'une étape : lien vers les résultats, exercices associés ou aucun exercice. */
export function SupportPlanStepExercises({
  employeeId,
  step,
  hasResults,
  exerciseAccess = null,
}: SupportPlanStepExercisesProps) {
  const exerciseCount = step.associatedExercises?.length ?? 0

  const stepHref = `/dashboard/conseiller/employees/${employeeId}/steps/${step.id}`

  if (hasResults) {
    return (
      <AppLink href={stepHref} className="pt-4 border-t border-brand-navy/5 block">
        <span className="text-[9px] font-bold text-brand-sage uppercase tracking-widest hover:underline">
          Voir les résultats →
        </span>
      </AppLink>
    )
  }

  if (exerciseCount === 0) {
    return (
      <div className="pt-4 border-t border-brand-navy/5">
        <span className="text-[10px] font-medium text-brand-navy/40 uppercase tracking-widest">
          Pas d'exercice associé
        </span>
        <StepNotesLink href={stepHref} />
      </div>
    )
  }

  const needsPaidPlan = !!step.associatedExercises?.some((type) =>
    requiresPaidPlan(exerciseAccess, type)
  )

  return (
    <div className="pt-4 border-t border-brand-navy/5">
      <span className="text-[10px] font-bold text-brand-navy/60 uppercase tracking-widest mb-2 block">
        {exerciseCount} exercice{exerciseCount > 1 ? 's' : ''} associé
        {exerciseCount > 1 ? 's' : ''}
      </span>
      <div className="flex flex-wrap gap-2">
        {step.associatedExercises?.map((exerciseType) => {
          const colors = EXERCISE_COLORS[exerciseType as ExerciseType]
          return (
            <span
              key={exerciseType}
              className={`px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-widest border ${colors ? `${colors.bg} ${colors.text} ${colors.border}` : 'bg-brand-navy/5 text-brand-navy/50 border-brand-navy/10'}`}
            >
              {getExerciseTitle(exerciseType)}
            </span>
          )
        })}
      </div>
      {needsPaidPlan && (
        <Badge variant="lavender" className="mt-3">
          Forfait requis pour certains exercices
        </Badge>
      )}
      {!exerciseAccess && (
        <p className="mt-3 text-[10px] text-brand-navy/50 uppercase tracking-widest">
          Les experts consultent uniquement les résultats des exercices.
        </p>
      )}
      <StepNotesLink href={stepHref} />
    </div>
  )
}
