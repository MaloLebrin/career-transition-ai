import { isExerciceResultType } from '#shared/constants/exercises'
import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import { redactEmployeePayload } from '#mappers/results_access_mapper'
import { AdvisorHomeService } from '#services/advisor_home_service'
import { EmailVerificationService } from '#services/email_verification_service'
import { EmployeesService } from '#services/employees_service'
import { ExerciseAccessService } from '#services/exercise_access_service'
import { exerciceResultStatusValues } from '#shared/constants/exercises'
import { exerciseCompletion } from '#shared/helpers/exercise_access'
import { getExerciseProgressByType } from '#shared/helpers/exercise_progress'
import { employeeToObject } from '#transformers/employee_transformer'
import { dashboardHomeFor } from '#shared/helpers/roles'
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
    private advisorHomeService: AdvisorHomeService,
    private emailVerification: EmailVerificationService
  ) {}

  public async index({ auth, response }: HttpContext) {
    const user = auth.user
    if (!user) {
      return response.unauthorized()
    }

    return response.redirect(dashboardHomeFor(user.role))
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

    if (!employee) throw new CandidateProfileNotFoundError()

    const latestStatusByType = new Map<string, { status: string; date: string }>()
    for (const result of employee.exerciseResults || []) {
      const type = String(result.type)
      const date = result.date ? result.date.toISO()! : (result.updatedAt?.toISO() ?? '')
      const current = latestStatusByType.get(type)

      if (!current || date > current.date) {
        latestStatusByType.set(type, { status: String(result.status), date })
      }
    }

    const completedTypes = new Set(
      [...latestStatusByType]
        .filter(([, { status }]) => status === exerciceResultStatusValues.COMPLETED)
        .map(([type]) => type)
    )
    const exerciseProgressByType = getExerciseProgressByType(employee.exerciseResults as any)

    // #100 : accès aux exercices (plan ou forfait) ; #101 : les résultats réservés
    // au forfait ne quittent pas le serveur pour un particulier non payé.
    const exerciseAccess = await this.exerciseAccess.resolve(employee)

    return (inertia as any).render('dashboard/employee/home/Home', {
      employee: redactEmployeePayload(employeeToObject(employee), exerciseAccess),
      ...exerciseCompletion(exerciseAccess, completedTypes),
      exerciseProgressByType,
      completedExerciseSlugs: [...completedTypes].filter(isExerciceResultType),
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

    const employee = await this.employeesService.findEmployeeForUser(user)
    if (!employee) throw new CandidateProfileNotFoundError()

    if (employee.onboarded) {
      return response.redirect('/dashboard/candidat')
    }

    return (inertia as any).render('dashboard/employee/onboarding/Onboarding', {
      employee: employeeToObject(employee),
      pendingEmail: await this.emailVerification.pendingEmailFor(user),
    })
  }
}
