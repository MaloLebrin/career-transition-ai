interface RefusalAlertProps {
  message: string | null
}

/** Motif d'un refus du serveur, au plus près du formulaire (voir `useRefusal`). */
export function RefusalAlert({ message }: RefusalAlertProps) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-xl bg-danger-soft p-4 text-sm font-semibold text-danger">
      {message}
    </p>
  )
}
