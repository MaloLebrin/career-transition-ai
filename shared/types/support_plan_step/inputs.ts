import type { AppointmentStatus } from '#shared/constants/appointment'
import type { ExerciceResultType } from '#shared/constants/exercises'

/**
 * Création d'un rendez-vous du plan d'accompagnement (payload de
 * `createStepValidator`). Dates en ISO 8601.
 */
export interface CreateSupportPlanStepInput {
  title?: string | null
  description?: string | null
  instructions?: string | null
  dueDate?: string | null
  scheduledAt?: string | null
  status?: AppointmentStatus
  locationOrLink?: string | null
  associatedExercises?: ExerciceResultType[]
  sortOrder?: number
  isLocked?: boolean
}

/**
 * Modification partielle d'un rendez-vous (payload de `updateStepValidator`) :
 * un champ absent est conservé, `associatedExercises` remplace la liste entière.
 * `completed` n'en fait pas partie : il est calculé, ou posé par une action dédiée (#219).
 */
export interface UpdateSupportPlanStepInput {
  title?: string | null
  description?: string | null
  instructions?: string | null
  dueDate?: string | null
  scheduledAt?: string | null
  endedAt?: string | null
  status?: AppointmentStatus
  locationOrLink?: string | null
  associatedExercises?: ExerciceResultType[]
  sortOrder?: number
  isLocked?: boolean
  notes?: string | null
}
