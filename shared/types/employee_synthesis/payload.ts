import type { CandidateEmployeeDto, EmployeeDto } from '#dtos/employee_dto'
import type EmployeeSynthesis from '#models/employee_synthesis'
import type ExerciseResult from '#models/exercise_result'

/** Synthèse vue par l'équipe. */
export type EmployeeSynthesisPayload = {
  employee: EmployeeDto
  synthesis: {
    shareStatus: EmployeeSynthesis['shareStatus']
    sharedAt: string | null
    expertCommentsShared: string | null
    expertNotesInternal: string | null
    executiveSummaryOverride: string | null
  }
  latestCompletedByType: Partial<Record<ExerciseResult['type'], number>>
}

/**
 * Synthèse destinée au candidat (page et PDF). Les champs réservés à l'équipe
 * sont typés `never` : le payload conseiller n'est pas assignable à ce type.
 */
export type CandidateSynthesisPayload = {
  employee: CandidateEmployeeDto
  synthesis: Omit<EmployeeSynthesisPayload['synthesis'], 'expertNotesInternal'> & {
    expertNotesInternal?: never
  }
  latestCompletedByType: EmployeeSynthesisPayload['latestCompletedByType']
}

/** Empreinte du contenu qu'un PDF généré maintenant reprendrait (#222). */
export type WithContentFingerprint = { contentFingerprint: string }
