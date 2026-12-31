import type ExerciseResult from '#models/exercise_result'
import type { TargetAction } from '#shared/types/exercise/tool'

/** Enregistrement d'un résultat (`ExerciseResultsService.saveResult`). */
export type SaveResultInput = {
  employeeId: number
  type: ExerciseResult['type']
  status: ExerciseResult['status']
  date?: string
  duration?: number
  data: Record<string, unknown>
  plan: Array<{ id: number; completed: boolean; lastUpdated?: string }>
}

/** Enregistrement d'un brouillon (`ExerciseResultsService.saveDraft`). */
export type SaveDraftInput = {
  employeeId: number
  type: ExerciseResult['type']
  data: Record<string, unknown>
  /** Ouvre une nouvelle tentative si l'exercice est déjà terminé (#217). */
  newAttempt?: boolean
}

/** Plan d'action d'une cible du ciblage (#236). */
export interface UpdateTargetActionsInput {
  employeeId: number
  target: string
  actions: TargetAction[]
}
