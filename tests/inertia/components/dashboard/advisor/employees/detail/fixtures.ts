import type { ExerciseAccess } from '#shared/types/exercise/access'
import type { ExerciseResult, SupportPlanStep } from '~/types'

export const planStep = (overrides: Partial<SupportPlanStep> = {}) =>
  ({
    id: 10,
    sortOrder: 0,
    completed: false,
    isLocked: false,
    associatedExercises: [],
    ...overrides,
  }) as SupportPlanStep

export const exerciseResult = (overrides: Partial<ExerciseResult> = {}) =>
  ({ id: 1, type: 'values', date: '2024-03-15', data: {}, ...overrides }) as ExerciseResult

/** Particulier sans forfait : seuls « motivation » et « valeurs » sont ouverts. */
export const unpaidAccess: ExerciseAccess = {
  accountType: 'b2c',
  unlockedExerciseSlugs: ['motivation', 'values'],
  lockedReason: 'payment',
  hasPaidAccess: false,
  freeExerciseTypes: ['motivation', 'values'],
  paymentsEnabled: true,
}
