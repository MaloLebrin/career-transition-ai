import { APPOINTMENTS_STATUSES, type AppointmentStatus } from '#shared/constants/appointment'
import { nextAppointmentStatuses } from '#shared/helpers/appointment'
import Button from '~/components/ui/Button'
import type { SupportPlanStep } from '~/types'

interface AppointmentStatusActionsProps {
  step: SupportPlanStep
  onChange: (step: SupportPlanStep, status: AppointmentStatus) => void
}

/** Libellé visible et nom accessible, qui commence par lui. */
const ACTIONS: Record<AppointmentStatus, { label: string; name: (rdv: string) => string }> = {
  [APPOINTMENTS_STATUSES.SCHEDULED]: {
    label: 'Remettre à planifié',
    name: (rdv) => `Remettre à planifié : ${rdv}`,
  },
  [APPOINTMENTS_STATUSES.COMPLETED]: { label: 'Terminé', name: (rdv) => `Terminé : ${rdv}` },
  [APPOINTMENTS_STATUSES.NO_SHOW]: { label: 'Absent', name: (rdv) => `Absent : ${rdv}` },
  [APPOINTMENTS_STATUSES.CANCELLED]: { label: 'Annuler', name: (rdv) => `Annuler le ${rdv}` },
}

/** Statuts qu'on peut donner au rendez-vous (#237) ; rien pour une étape sans date. */
export function AppointmentStatusActions({ step, onChange }: AppointmentStatusActionsProps) {
  const statuses = nextAppointmentStatuses(step)
  if (statuses.length === 0) return null
  const rdv = `RDV ${(step.sortOrder ?? 0) + 1}`

  return (
    <div role="group" aria-label={`Statut du ${rdv}`} className="flex flex-wrap items-center gap-2">
      <span className="text-caption text-muted">Rendez-vous</span>
      {statuses.map((status) => (
        <Button
          key={status}
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10"
          onClick={() => onChange(step, status)}
          aria-label={ACTIONS[status].name(rdv)}
        >
          {ACTIONS[status].label}
        </Button>
      ))}
    </div>
  )
}
