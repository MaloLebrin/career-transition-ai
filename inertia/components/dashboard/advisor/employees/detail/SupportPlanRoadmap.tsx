import type { AppointmentStatus } from '#shared/constants/appointment'
import { exerciceResultStatusValues } from '#shared/constants/exercises'
import { resultsForStep } from '#shared/helpers/support_plan'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import type { ExerciseResult, SupportPlanStep } from '~/types'
import { LatestExerciseResults } from './LatestExerciseResults'
import { SupportPlanStepCard } from './SupportPlanStepCard'

interface SupportPlanRoadmapProps {
  employeeId: string
  plan: SupportPlanStep[]
  results: ExerciseResult[]
  /** Actions affichées seulement si le serveur les accepte (`canManageSupportPlan`, #218). */
  canManage?: boolean
  /** Accès d'un particulier aux exercices, `null` pour un candidat de cabinet. */
  exerciseAccess?: ExerciseAccess | null
  onAddStep: () => void
  onToggleLock: (step: SupportPlanStep) => void
  onToggleCompleted: (step: SupportPlanStep) => void
  onChangeAppointmentStatus: (step: SupportPlanStep, status: AppointmentStatus) => void
  onEditStep: (step: SupportPlanStep) => void
  onDeleteStep: (step: SupportPlanStep) => void
}

/** Feuille de route du candidat (étapes) suivie des derniers résultats d'exercices. */
export function SupportPlanRoadmap({
  employeeId,
  plan,
  results,
  canManage = true,
  exerciseAccess = null,
  onAddStep,
  onToggleLock,
  onToggleCompleted,
  onChangeAppointmentStatus,
  onEditStep,
  onDeleteStep,
}: SupportPlanRoadmapProps) {
  // Un brouillon n'est pas un résultat à consulter (#219).
  const finished = results.filter(({ status }) => status !== exerciceResultStatusValues.DRAFT)

  return (
    <Card className="p-10">
      <div className="flex items-center justify-between mb-8">
        <h3 className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest">
          Feuille de Route
        </h3>
        {canManage && (
          <Button
            variant="outline"
            size="sm"
            onClick={onAddStep}
            icon={
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 4v16m8-8H4"
                />
              </svg>
            }
          >
            Ajouter un RDV
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {plan.map((step) => (
          <SupportPlanStepCard
            key={step.id}
            employeeId={employeeId}
            step={step}
            canManage={canManage}
            exerciseAccess={exerciseAccess}
            hasResults={resultsForStep(step, finished).length > 0}
            onToggleLock={onToggleLock}
            onToggleCompleted={onToggleCompleted}
            onChangeAppointmentStatus={onChangeAppointmentStatus}
            onEdit={onEditStep}
            onDelete={onDeleteStep}
          />
        ))}
      </div>
      <LatestExerciseResults employeeId={employeeId} results={results} />
    </Card>
  )
}
