import { CheckCircle2, Circle } from 'lucide-react'
import { formatDate } from '#shared/helpers/date'
import type { TargetAction } from '#shared/types/exercise/tool'

export function targetActionDueText(dueDate: string): string {
  return `Pour le ${formatDate(dueDate, { day: 'numeric', month: 'long', year: 'numeric' })}`
}

/** Plan d'action d'une cible en lecture seule (#236) ; rien sans action. */
export function TargetActionList({ actions }: { actions: TargetAction[] }) {
  if (actions.length === 0) return null
  return (
    <div className="mt-4 space-y-2 border-t border-hairline pt-4">
      <p className="text-sm font-semibold text-ink">Plan d’action</p>
      <ul className="space-y-2">
        {actions.map((action) => {
          const Icon = action.done ? CheckCircle2 : Circle
          return (
            <li key={action.id} className="flex items-start gap-2 text-sm text-ink-soft">
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${action.done ? 'text-success' : 'text-muted'}`}
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">
                <span className="sr-only">{action.done ? 'Fait : ' : 'À faire : '}</span>
                {action.label}
                {action.dueDate && (
                  <span className="block text-caption text-muted">
                    {targetActionDueText(action.dueDate)}
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
