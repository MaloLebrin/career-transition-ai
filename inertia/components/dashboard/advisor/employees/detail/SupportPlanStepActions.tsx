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

const ACTION_CLASS =
  'flex h-10 w-10 items-center justify-center rounded-xl transition-colors cursor-pointer'

/** Actions d'une étape de la feuille de route (verrou, édition, suppression), toujours visibles. */
export function SupportPlanStepActions({
  step,
  onToggleLock,
  onEdit,
  onDelete,
}: SupportPlanStepActionsProps) {
  const lockLabel = step.isLocked ? 'Déverrouiller' : 'Verrouiller'
  const stepLabel = `le RDV ${(step.sortOrder ?? 0) + 1}`

  return (
    <div className="ml-auto flex shrink-0 items-center">
      <button
        type="button"
        onClick={isolated(() => onToggleLock(step))}
        className={`${ACTION_CLASS} ${
          step.isLocked
            ? 'bg-warning-soft text-warning hover:bg-warning-soft/70'
            : 'bg-accent-soft text-accent hover:bg-accent-soft/70'
        }`}
        title={lockLabel}
        aria-label={`${lockLabel} ${stepLabel}`}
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
        type="button"
        onClick={isolated(() => onEdit(step))}
        className={`${ACTION_CLASS} text-muted hover:bg-surface-soft hover:text-ink`}
        title="Modifier"
        aria-label={`Modifier ${stepLabel}`}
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
        type="button"
        onClick={isolated(() => onDelete(step))}
        className={`${ACTION_CLASS} text-muted hover:bg-danger-soft hover:text-danger`}
        title="Supprimer"
        aria-label={`Supprimer ${stepLabel}`}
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
