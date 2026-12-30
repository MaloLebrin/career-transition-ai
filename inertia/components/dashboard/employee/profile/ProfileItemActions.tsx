import { Pencil, Trash } from 'lucide-react'

interface ProfileItemActionsProps {
  /** Élément visé, pour des libellés distincts : « l’expérience Comptable ». */
  itemLabel: string
  onEdit: () => void
  onDelete: () => void
  className?: string
}

const ACTION_CLASS =
  'flex h-10 w-10 items-center justify-center rounded-lg text-muted transition-colors cursor-pointer'

/** Modifier / supprimer une ligne du profil : toujours visibles, un écran tactile n'a pas de survol. */
export function ProfileItemActions({
  itemLabel,
  onEdit,
  onDelete,
  className = '',
}: ProfileItemActionsProps) {
  return (
    <div className={`flex shrink-0 gap-1 ${className}`}>
      <button
        type="button"
        onClick={onEdit}
        className={`${ACTION_CLASS} hover:bg-surface-soft hover:text-ink`}
        title="Modifier"
        aria-label={`Modifier ${itemLabel}`}
      >
        <Pencil className="w-4 h-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={onDelete}
        className={`${ACTION_CLASS} hover:bg-danger-soft hover:text-danger`}
        title="Supprimer"
        aria-label={`Supprimer ${itemLabel}`}
      >
        <Trash className="w-4 h-4" aria-hidden />
      </button>
    </div>
  )
}
