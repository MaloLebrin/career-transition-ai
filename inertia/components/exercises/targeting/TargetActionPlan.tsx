import { router } from '@inertiajs/react'
import { Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { TARGET_ACTION_LIMITS } from '#shared/helpers/exercise/target_actions'
import type { TargetAction } from '#shared/types/exercise/tool'
import Button from '~/components/ui/Button'
import Input from '~/components/ui/Input'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import { useRefusal } from '~/hooks/use_refusal'
import { targetActionDueText } from './TargetActionList'

const TARGET_ACTIONS_URL = '/dashboard/candidat/exercises/targeting/actions'

interface TargetActionPlanProps {
  target: { key: string; name: string; actions: TargetAction[] }
}

const newActionId = () => Math.random().toString(36).slice(2, 11)

/**
 * Plan d'action d'une cible, modifiable par le candidat (#236) : ajouter, cocher,
 * retirer. Chaque geste envoie la liste complète ; le ciblage et son analyse IA
 * ne changent pas.
 */
export function TargetActionPlan({ target }: TargetActionPlanProps) {
  const [label, setLabel] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [invalid, setInvalid] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  const { refusal, whenAccepted } = useRefusal()
  const full = target.actions.length >= TARGET_ACTION_LIMITS.PER_TARGET

  const save = (actions: TargetAction[], accepted: () => void = () => {}) => {
    setProcessing(true)
    setInvalid(null)
    router.put(
      TARGET_ACTIONS_URL,
      { target: target.key, actions },
      {
        preserveScroll: true,
        preserveState: true,
        only: ['result'],
        ...whenAccepted(accepted),
        onError: (errors) =>
          setInvalid(Object.values(errors)[0] ?? 'Cette action n’a pas pu être enregistrée.'),
        onFinish: () => setProcessing(false),
      }
    )
  }

  const add = (event: FormEvent) => {
    event.preventDefault()
    if (!label.trim()) {
      setInvalid('Décrivez l’action à mener.')
      return
    }
    save(
      [
        ...target.actions,
        { id: newActionId(), label: label.trim(), dueDate: dueDate || null, done: false },
      ],
      () => {
        setLabel('')
        setDueDate('')
      }
    )
  }

  return (
    <section
      aria-label={`Plan d’action pour ${target.name}`}
      className="mt-4 space-y-4 border-t border-hairline pt-4"
    >
      <h5 className="text-sm font-semibold text-ink">Plan d’action</h5>
      {target.actions.length === 0 ? (
        <p className="text-sm text-muted">Aucune action pour le moment.</p>
      ) : (
        <ul className="space-y-3">
          {target.actions.map((action) => (
            <li key={action.id} className="flex items-start gap-2">
              <label className="flex min-w-0 grow cursor-pointer items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={action.done}
                  disabled={processing}
                  onChange={() =>
                    save(
                      target.actions.map((item) =>
                        item.id === action.id ? { ...item, done: !item.done } : item
                      )
                    )
                  }
                  className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-primary"
                />
                <span className="min-w-0 break-words">
                  <span className={action.done ? 'text-muted line-through' : 'text-ink'}>
                    {action.label}
                  </span>
                  {action.dueDate && (
                    <span className="block text-caption text-muted">
                      {targetActionDueText(action.dueDate)}
                    </span>
                  )}
                </span>
              </label>
              <button
                type="button"
                aria-label={`Supprimer l’action ${action.label}`}
                disabled={processing}
                onClick={() => save(target.actions.filter((item) => item.id !== action.id))}
                className="shrink-0 cursor-pointer rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-soft hover:text-danger disabled:cursor-not-allowed"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <RefusalAlert message={refusal ?? invalid} />
      {full ? (
        <p className="text-sm text-muted">
          {TARGET_ACTION_LIMITS.PER_TARGET} actions au plus par cible.
        </p>
      ) : (
        <form onSubmit={add} noValidate className="space-y-3">
          <Input
            label="Nouvelle action"
            placeholder="Ex. : envoyer ma candidature"
            value={label}
            maxLength={TARGET_ACTION_LIMITS.LABEL_LENGTH}
            onChange={(event) => setLabel(event.target.value)}
          />
          <Input
            label="Échéance (facultative)"
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
          <Button type="submit" variant="outline" size="sm" isLoading={processing}>
            Ajouter l’action
          </Button>
        </form>
      )}
    </section>
  )
}
