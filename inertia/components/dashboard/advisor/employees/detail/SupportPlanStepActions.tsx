import type React from 'react'
import type { SupportPlanStep } from '~/types'

interface SupportPlanStepActionsProps {
  step: SupportPlanStep
  onToggleLock: (step: SupportPlanStep) => void
  onEdit: (step: SupportPlanStep) => void
  onDelete: (step: SupportPlanStep) => void
}

/** Le clic ne remonte pas jusqu'à la carte de l'étape. */
function isolated(action: () => void) {
  return (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    action()
  }
}

/** Actions d'une étape de la feuille de route, visibles au survol : verrou, édition, suppression. */
export function SupportPlanStepActions({
  step,
  onToggleLock,
  onEdit,
  onDelete,
}: SupportPlanStepActionsProps) {
  return (
    <div className="flex shrink-0 items-center gap-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
      <button
        onClick={isolated(() => onToggleLock(step))}
        className={`p-2 rounded-xl transition-colors ${
          step.isLocked
            ? 'bg-amber-100 text-amber-600 hover:bg-amber-200'
            : 'bg-brand-sage/10 text-brand-sage hover:bg-brand-sage/20'
        }`}
        title={step.isLocked ? 'Déverrouiller' : 'Verrouiller'}
      >
        {step.isLocked ? (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        ) : (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"
            />
          </svg>
        )}
      </button>
      <button
        onClick={isolated(() => onEdit(step))}
        className="p-2 rounded-xl bg-brand-navy/5 text-brand-navy/60 hover:bg-brand-navy/10 transition-colors"
        title="Modifier"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
          />
        </svg>
      </button>
      <button
        onClick={isolated(() => onDelete(step))}
        className="p-2 rounded-xl bg-red-50 text-red-500 hover:bg-red-100 transition-colors"
        title="Supprimer"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
      </button>
    </div>
  )
}
