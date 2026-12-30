import type { EmployeeData } from '../../types/employee'
import PlanStepItem from './PlanStepItem'

/**
 * Feuille de route du candidat. L'état « validée » vient du serveur seul : le
 * déduire de l'avancement présentait un brouillon à 100 % comme validé (#219).
 */
export default function PlanStepsTimeline({
  plan,
  exercises,
}: {
  plan: EmployeeData['plan']
  exercises: EmployeeData['exercises']
}) {
  return (
    <div className="space-y-10">
      {plan.map((step, idx) => (
        <PlanStepItem
          key={step.id}
          step={step}
          index={idx}
          stepDone={step.completed}
          isLocked={Boolean(step.isLocked)}
          exercises={exercises}
        />
      ))}
    </div>
  )
}
