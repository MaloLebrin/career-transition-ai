import { APPOINTMENTS_STATUSES, type AppointmentStatus } from '#shared/constants/appointment'

export interface AppointmentState {
  status: AppointmentStatus
  /** ISO 8601, vide pour une étape sans rendez-vous. */
  scheduledAt?: string | null
}

/** L'heure du rendez-vous est passée (ou atteinte). `false` sans date. */
export function hasAppointmentStarted(
  scheduledAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  return !!scheduledAt && new Date(scheduledAt).getTime() <= now.getTime()
}

/**
 * Statuts qu'un membre de l'équipe peut poser sur un rendez-vous (#237), même
 * règle pour le serveur et pour les boutons affichés :
 *
 * - planifié : l'annuler ; une fois l'heure passée, le dire terminé ou noter l'absence ;
 * - terminé, annulé ou absent : seulement revenir à « planifié » ;
 * - étape sans date : rien.
 */
export function nextAppointmentStatuses(
  { status, scheduledAt }: AppointmentState,
  now: Date = new Date()
): AppointmentStatus[] {
  if (!scheduledAt) return []
  if (status !== APPOINTMENTS_STATUSES.SCHEDULED) return [APPOINTMENTS_STATUSES.SCHEDULED]
  return hasAppointmentStarted(scheduledAt, now)
    ? [
        APPOINTMENTS_STATUSES.COMPLETED,
        APPOINTMENTS_STATUSES.NO_SHOW,
        APPOINTMENTS_STATUSES.CANCELLED,
      ]
    : [APPOINTMENTS_STATUSES.CANCELLED]
}
