import type { AppointmentStatus } from '#shared/constants/appointment'
import { ExerciseType } from './ExerciseType'

export interface SupportPlanStep {
  id: number
  title?: string
  description?: string
  instructions?: string
  dueDate?: string
  scheduledAt?: string
  endedAt?: string
  status: AppointmentStatus
  locationOrLink?: string
  completed: boolean
  notes?: string
  associatedExercises?: ExerciseType[]
  lastUpdated?: string
  isLocked?: boolean
  sortOrder?: number
}
