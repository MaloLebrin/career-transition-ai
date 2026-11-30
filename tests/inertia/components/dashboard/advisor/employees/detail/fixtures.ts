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
