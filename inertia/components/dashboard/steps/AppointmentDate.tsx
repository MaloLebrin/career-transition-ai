import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENTS_STATUSES,
  type AppointmentStatus,
} from '#shared/constants/appointment'
import { formatDateTimeFR } from '#shared/helpers/date'
import Badge, { type BadgeTone } from '~/components/ui/Badge'

const TONES: Record<AppointmentStatus, BadgeTone> = {
  [APPOINTMENTS_STATUSES.SCHEDULED]: 'neutral',
  [APPOINTMENTS_STATUSES.COMPLETED]: 'success',
  [APPOINTMENTS_STATUSES.CANCELLED]: 'danger',
  [APPOINTMENTS_STATUSES.NO_SHOW]: 'warning',
}

interface AppointmentDateProps {
  scheduledAt?: string | null
  status?: AppointmentStatus
}

/**
 * Date d'un rendez-vous et, s'il n'est plus simplement planifié, son statut
 * (#237) : une date annulée est barrée. Rien pour une étape sans date.
 */
export function AppointmentDate({
  scheduledAt,
  status = APPOINTMENTS_STATUSES.SCHEDULED,
}: AppointmentDateProps) {
  if (!scheduledAt) return null
  const date = formatDateTimeFR(scheduledAt)

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {status === APPOINTMENTS_STATUSES.CANCELLED ? <s>{date}</s> : <span>{date}</span>}
      {status !== APPOINTMENTS_STATUSES.SCHEDULED && (
        <Badge variant={TONES[status]}>{APPOINTMENT_STATUS_LABELS[status]}</Badge>
      )}
    </span>
  )
}
