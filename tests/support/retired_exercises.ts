import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import type ExerciseResult from '#models/exercise_result'
import type { ExerciceResultType } from '#shared/constants/exercises'
import db from '@adonisjs/lucid/services/db'

/** Types retirés du catalogue (#228) : des lignes peuvent subsister en production. */
export const RETIRED_EXERCISE_TYPES = ['competencies', 'cv_analysis'] as const

const CHECKS = [
  { table: 'exercise_results', column: 'type', name: 'exercise_results_type_check' },
  {
    table: 'support_plan_step_exercises',
    column: 'exercise_type',
    name: 'support_plan_step_exercises_exercise_type_check',
  },
]

/**
 * Une base neuve refuse les types retirés, celle de production les accepte : lève
 * la contrainte le temps d'un test. La fonction rendue supprime ces lignes et remet
 * la contrainte à l'identique (à renvoyer par `group.each.setup`).
 */
export async function allowRetiredExercises(): Promise<() => Promise<void>> {
  const definitions = await Promise.all(
    CHECKS.map(async ({ name }) => {
      const { rows } = await db.rawQuery(
        'SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = ?',
        [name]
      )
      return rows[0].definition as string
    })
  )
  for (const { table, name } of CHECKS) {
    await db.rawQuery(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`)
  }

  return async () => {
    for (const [index, { table, column, name }] of CHECKS.entries()) {
      await db
        .from(table)
        .whereIn(column, [...RETIRED_EXERCISE_TYPES])
        .delete()
      await db.rawQuery(`ALTER TABLE "${table}" ADD CONSTRAINT "${name}" ${definitions[index]}`)
    }
  }
}

type RetiredType = (typeof RETIRED_EXERCISE_TYPES)[number]

export const createRetiredResult = (
  employeeId: number,
  type: RetiredType,
  fields: Partial<ExerciseResult> = {}
) =>
  ExerciseResultFactory.merge({
    employeeId,
    ...fields,
    type: type as unknown as ExerciceResultType,
  }).create()

export const attachRetiredExercise = (supportPlanStepId: number, type: RetiredType) =>
  SupportPlanStepExerciseFactory.merge({
    supportPlanStepId,
    exerciseType: type as unknown as ExerciceResultType,
  }).create()
