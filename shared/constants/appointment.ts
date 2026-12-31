export const APPOINTMENTS_STATUSES = {
  SCHEDULED: 'scheduled',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  NO_SHOW: 'no_show',
} as const

export type AppointmentStatus = (typeof APPOINTMENTS_STATUSES)[keyof typeof APPOINTMENTS_STATUSES]

export const appointmentStatusValues = Object.values(APPOINTMENTS_STATUSES)

/**
 * Libellés du statut d'un rendez-vous (#237). « RDV » y figure toujours : l'étape
 * a son propre état (« Validée », « À faire »), indépendant de celui-ci.
 */
export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  [APPOINTMENTS_STATUSES.SCHEDULED]: 'RDV planifié',
  [APPOINTMENTS_STATUSES.COMPLETED]: 'RDV terminé',
  [APPOINTMENTS_STATUSES.CANCELLED]: 'RDV annulé',
  [APPOINTMENTS_STATUSES.NO_SHOW]: 'Absence au RDV',
}

/** Durée inscrite dans l'export `.ics` : l'application n'enregistre que l'heure de début. */
export const APPOINTMENT_DEFAULT_DURATION_MINUTES = 60
