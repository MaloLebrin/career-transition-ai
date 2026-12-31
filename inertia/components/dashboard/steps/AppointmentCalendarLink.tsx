import { APPOINTMENTS_STATUSES, type AppointmentStatus } from '#shared/constants/appointment'
import { hasAppointmentStarted } from '#shared/helpers/appointment'
import { CalendarPlus } from 'lucide-react'

interface AppointmentCalendarLinkProps {
  /** Page de l'étape : l'export en est le sous-chemin `/calendar`. */
  stepHref: string
  /** « RDV 2 » : distingue les liens d'une même page. */
  name: string
  scheduledAt?: string | null
  status?: AppointmentStatus
}

/**
 * Téléchargement `.ics` d'un rendez-vous à venir (#237). Annulé, le fichier
 * retire ou barre l'événement déjà ajouté.
 */
export function AppointmentCalendarLink({
  stepHref,
  name,
  scheduledAt,
  status,
}: AppointmentCalendarLinkProps) {
  if (!scheduledAt || hasAppointmentStarted(scheduledAt)) return null
  const label =
    status === APPOINTMENTS_STATUSES.CANCELLED ? 'Mettre à jour mon agenda' : 'Ajouter à mon agenda'

  return (
    <a
      href={`${stepHref}/calendar`}
      download
      aria-label={`${label} : ${name}`}
      className="inline-flex min-h-6 items-center gap-1.5 text-sm font-semibold text-accent underline-offset-4 hover:underline"
    >
      <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
      {label}
    </a>
  )
}
