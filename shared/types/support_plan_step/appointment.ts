import type { DateTime } from 'luxon'

/** Ce qu'une écriture a changé au rendez-vous d'une étape, à annoncer (#237). */
export type AppointmentChange =
  | { kind: 'scheduled' }
  | { kind: 'rescheduled' | 'cancelled'; previous: DateTime }

/** Même changement, vu par le conseiller de la fiche : `at` est l'horaire concerné. */
export interface TeamAppointmentChange {
  kind: AppointmentChange['kind']
  at: DateTime
  stepId: number
}

/** Bilan d'un passage du rappel de la veille (#237). */
export interface AppointmentRemindersResult {
  sent: number
  failed: number
}

/** Fichier `.ics` à télécharger (#237). */
export interface AppointmentCalendarFile {
  fileName: string
  content: string
}
