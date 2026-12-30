import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import Note from '#models/note'
import SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { exerciceResultStatusValues } from '#shared/constants/exercises'

/**
 * Vue d'une étape du plan d'accompagnement, côté équipe et côté candidat (#219).
 * Étape ou fiche hors de portée → `firstOrFail`, donc la page 404.
 */
export class SupportPlanStepDetailsService {
  /**
   * Vue de l'équipe : tous les résultats, brouillons compris (`status` les
   * distingue), et les notes du rendez-vous comme de chacun de ces résultats.
   */
  public async forTeam(user: User, employeeId: number, stepId: number) {
    const employee = await Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(user))
      .firstOrFail()
    const step = await SupportPlanStep.query()
      .where('id', stepId)
      .where('employeeId', employee.id)
      .preload('exercises', (query) => query.orderBy('sortOrder'))
      .firstOrFail()
    const results = await this.resultsOf(step)
    const notes = await Note.query()
      .where('employeeId', employee.id)
      .where((query) => {
        query.where('supportPlanStepId', step.id).orWhereIn(
          'exerciseResultId',
          results.map((result) => result.id)
        )
      })
      .preload('author')
      .orderBy('createdAt', 'desc')

    return { employee, step, results, notes }
  }

  /**
   * Vue du candidat : jamais une étape verrouillée, seulement des résultats
   * terminés, aucune note (celles de l'équipe peuvent être privées).
   */
  public async forCandidate(user: User, stepId: number) {
    const employee = await Employee.query()
      .where('userId', user.id)
      .where(teamEmployeeScope(user))
      .firstOrFail()
    const step = await SupportPlanStep.query()
      .where('id', stepId)
      .where('employeeId', employee.id)
      .where('isLocked', false)
      .preload('exercises', (query) => query.orderBy('sortOrder'))
      .firstOrFail()
    const results = await this.resultsOf(step)

    return {
      employee,
      step,
      results: results.filter((result) => result.status === exerciceResultStatusValues.COMPLETED),
    }
  }

  private async resultsOf(step: SupportPlanStep): Promise<ExerciseResult[]> {
    if (step.exercises.length === 0) return []
    return ExerciseResult.query()
      .where('employeeId', step.employeeId)
      .whereIn(
        'type',
        step.exercises.map((exercise) => exercise.exerciseType)
      )
      .orderBy('createdAt', 'desc')
  }
}
