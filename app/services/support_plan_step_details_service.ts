import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { NotesService } from '#services/notes_service'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { exerciceResultStatusValues, isExerciceResultType } from '#shared/constants/exercises'

/**
 * Vue d'une étape du plan d'accompagnement, côté équipe et côté candidat (#219).
 * Étape ou fiche hors de portée → `firstOrFail`, donc la page 404.
 */
export class SupportPlanStepDetailsService {
  private readonly notes = new NotesService()

  /**
   * Vue de l'équipe : tous les résultats, brouillons compris (`status` les
   * distingue), et les notes du rendez-vous comme de chacun de ces résultats
   * (les privées des autres membres exceptées, #230).
   */
  public async forTeam(user: User, employeeId: number, stepId: number) {
    const { employee, step } = await this.findForTeam(user, employeeId, stepId)
    const results = await this.resultsOf(step)
    const notes = await this.notes.listForTeam(user, employee.id, {
      supportPlanStepId: step.id,
      exerciseResultIds: results.map((result) => result.id),
    })

    return { employee, step, results, notes }
  }

  /**
   * Vue du candidat : jamais une étape verrouillée, seulement des résultats
   * terminés, aucune note (celles de l'équipe peuvent être privées).
   */
  public async forCandidate(user: User, stepId: number) {
    const { employee, step } = await this.findForCandidate(user, stepId)
    const results = await this.resultsOf(step)

    return {
      employee,
      step,
      results: results.filter((result) => result.status === exerciceResultStatusValues.COMPLETED),
    }
  }

  /** Droit de lecture de l'équipe sur une étape, partagé avec l'export `.ics` (#237). */
  public async findForTeam(user: User, employeeId: number, stepId: number) {
    const employee = await Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(user))
      .firstOrFail()
    const step = await SupportPlanStep.query()
      .where('id', stepId)
      .where('employeeId', employee.id)
      .preload('exercises', (query) => query.orderBy('sortOrder'))
      .firstOrFail()
    return { employee, step }
  }

  /** Droit de lecture du candidat : ses étapes ouvertes seulement. */
  public async findForCandidate(user: User, stepId: number) {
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
    return { employee, step }
  }

  private async resultsOf(step: SupportPlanStep): Promise<ExerciseResult[]> {
    const types = step.exercises
      .map((exercise) => exercise.exerciseType)
      .filter(isExerciceResultType)
    if (types.length === 0) return []
    return ExerciseResult.query()
      .where('employeeId', step.employeeId)
      .whereIn('type', types)
      .orderBy('createdAt', 'desc')
  }
}
