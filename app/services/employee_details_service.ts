import Employee from '#models/employee'
import type User from '#models/user'
import { teamEmployeeScope } from '#services/team_employee_scope_service'

/**
 * Lectures d'une fiche candidat avec ses relations, pour les pages et le
 * dossier (#245). Toujours dans le périmètre de `user` (`teamEmployeeScope`).
 * Fiche hors de portée → `firstOrFail`, donc la page 404, et non une erreur de
 * domaine qui ramènerait à la page précédente.
 */
export class EmployeeDetailsService {
  /** Fiche complète vue par l'équipe : parcours, exercices et plan d'accompagnement. */
  public async forTeam(user: User, employeeId: number): Promise<Employee> {
    return this.withPlan(this.career(user).where('id', employeeId)).firstOrFail()
  }

  /** Fiche complète rattachée au compte de `user` : son propre profil. */
  public async forOwnProfile(user: User): Promise<Employee> {
    return this.withPlan(this.career(user).where('userId', user.id)).firstOrFail()
  }

  /** Fiche du dossier ZIP : sans le plan, que l'archive ne contient pas. `null` hors périmètre. */
  public async forDossier(user: User, employeeId: number): Promise<Employee | null> {
    return this.career(user).where('id', employeeId).first()
  }

  /** Fiche et résultats d'exercice seulement (liste des exercices du candidat). */
  public async withExerciseResults(user: User, employeeId: number): Promise<Employee> {
    return Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(user))
      .preload('exerciseResults')
      .firstOrFail()
  }

  private career(user: User) {
    return Employee.query()
      .where(teamEmployeeScope(user))
      .preload('skills', (query) => query.pivotColumns(['level']))
      .preload('experiences')
      .preload('educations')
      .preload('exerciseResults')
  }

  private withPlan(query: ReturnType<EmployeeDetailsService['career']>) {
    return query.preload('supportPlanSteps', (steps) => steps.preload('exercises'))
  }
}
