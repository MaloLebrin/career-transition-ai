import { redactEmployeePayload } from '#mappers/results_access_mapper'
import Employee from '#models/employee'
import { AdvisorHomeService } from '#services/advisor_home_service'
import { EmployeesService } from '#services/employees_service'
import { ExerciseAccessService } from '#services/exercise_access_service'
import { EXERCISE_LIST } from '#shared/constants/exercises'
import { getExerciseProgressByType } from '#shared/helpers/exercise_progress'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { employeeToObject } from '#transformers/employee_transformer'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Redirects authenticated user to the correct dashboard area based on role.
 */
@inject()
export default class DashboardController {
  constructor(
    private employeesService: EmployeesService,
    private exerciseAccess: ExerciseAccessService,
    private advisorHomeService: AdvisorHomeService
  ) {}

  public async index({ auth, response }: HttpContext) {
    const user = auth.user
    if (!user) {
      return response.unauthorized()
    }

    switch (user.role) {
      case USERS_ROLES.EMPLOYEE:
        return response.redirect('/dashboard/candidat')
      case USERS_ROLES.ADVISOR:
      case USERS_ROLES.ADMIN:
        return response.redirect('/dashboard/conseiller')
      case USERS_ROLES.SUPER_ADMIN:
        return response.redirect('/dashboard/super-admin')
      default:
        return response.redirect('/dashboard/conseiller')
    }
  }

  /**
   * Advisor/admin dashboard home (Inertia) : agrégats SQL bornés (#176).
   */
  public async advisorHome({ inertia, auth, response }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    return (inertia as any).render(
      'dashboard/conseiller/home/Home',
      await this.advisorHomeService.home(user)
    )
  }

  /**
   * Candidat dashboard home (Inertia).
   */
  public async candidatHome({ inertia, auth, response }: HttpContext) {
    const user = auth.user
    if (!user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.findEmployeeForUser(user, { withAdvisor: true })

    if (!employee) {
      return response.unauthorized()
    }

    const latestStatusByType = new Map<string, { status: string; date: string }>()
    for (const result of employee.exerciseResults || []) {
      const type = String(result.type)
      const date = result.date ? result.date.toISO()! : (result.updatedAt?.toISO() ?? '')
      const current = latestStatusByType.get(type)

      if (!current || date > current.date) {
        latestStatusByType.set(type, { status: String(result.status), date })
      }
    }

    let completedExercises = 0
    for (const latest of latestStatusByType.values()) {
      if (latest.status === 'completed') {
        completedExercises += 1
      }
    }

    const totalExercises = EXERCISE_LIST.length
    const exerciseCompletionPercent =
      totalExercises > 0 ? Math.round((completedExercises / totalExercises) * 100) : 0
    const exerciseProgressByType = getExerciseProgressByType(employee.exerciseResults as any)

    // #100 : accès aux exercices (plan ou forfait) ; #101 : les résultats réservés
    // au forfait ne quittent pas le serveur pour un particulier non payé.
    const exerciseAccess = await this.exerciseAccess.resolve(employee)

    return (inertia as any).render('dashboard/employee/home/Home', {
      employee: redactEmployeePayload(employeeToObject(employee), exerciseAccess),
      completedExercises,
      totalExercises,
      exerciseCompletionPercent,
      exerciseProgressByType,
      advisor: employee.advisor ? { name: employee.advisor.name } : null,
      exerciseAccess,
    })
  }

  /**
   * Candidat dashboard onboarding (Inertia).
   */
  public async candidatOnboarding({ inertia, auth, response }: HttpContext) {
    const user = auth.user
    if (!user) {
      return response.unauthorized()
    }

    const employee = await Employee.query()
      .where('user_id', user.id)
      .preload('skills')
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))
      .preload('experiences')
      .preload('educations')
      .first()

    if (!employee) {
      return response.unauthorized()
    }

    if (employee.onboarded) {
      return response.redirect('/dashboard/candidat')
    }

    return (inertia as any).render('dashboard/employee/onboarding/Onboarding', {
      employee: employeeToObject(employee),
    })
  }
}
