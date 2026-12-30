import {
  mapEmployee,
  mapEmployeeForCandidate,
  mapExerciseResult,
  mapSupportPlanStep,
  mapSupportPlanStepForCandidate,
} from '#mappers/employee_mapper'
import { mapNoteForTeam } from '#mappers/note_mapper'
import { redactEmployeePayload, redactExerciseResults } from '#mappers/results_access_mapper'
import Employee from '#models/employee'
import Note from '#models/note'
import Skill from '#models/skill'
import {
  CANDIDATE_DOCUMENTS_URL,
  CandidateDocumentsService,
  advisorDocumentsUrl,
} from '#services/candidate_documents_service'
import { AdvisorAssignmentService } from '#services/advisor_assignment_service'
import { buildDossierArchive, dossierZipFilename } from '#services/dossier_export_service'
import type { CandidateDataRights } from '#shared/types/candidate_data/requests'
import { EmailVerificationService } from '#services/email_verification_service'
import { EmployeesService } from '#services/employees_service'
import { ExerciseAccessService } from '#services/exercise_access_service'
import { NotesService } from '#services/notes_service'
import { SupportPlanStepDetailsService } from '#services/support_plan_step_details_service'
import { isB2cAccount } from '#shared/helpers/b2c_access'
import { parseEmployeeListParams } from '#shared/helpers/employee/list_params'
import { canManageSupportPlan } from '#shared/helpers/support_plan'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { createEmployeeValidator } from '#validators/employee/employee_create_validator'
import { updateEmployeeStatusValidator } from '#validators/employee/employee_status_validator'
import { updateEmployeeValidator } from '#validators/employee/employee_update_validator'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

@inject()
export default class EmployeesController {
  constructor(
    private employeesService: EmployeesService,
    private candidateDocuments: CandidateDocumentsService,
    private exerciseAccess: ExerciseAccessService,
    private emailVerification: EmailVerificationService,
    private stepDetails: SupportPlanStepDetailsService,
    private notes: NotesService,
    private assignments: AdvisorAssignmentService
  ) {}

  /**
   * Inertia form: resend onboarding link for an existing employee.
   * POST /dashboard/conseiller/employees/:id/onboarding/resend
   */
  public async resendOnboardingLink({ params, auth, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    const employee = await this.employeesService.findForTeam(user, Number(params.id))
    await this.employeesService.resendOnboardingLink(employee)

    session.flash('success', 'Lien d’onboarding renvoyé.')
    return response.redirect().back()
  }

  /**
   * Inertia form: change the tracking status (active, on hold, completed).
   * PUT /dashboard/conseiller/employees/:id/status
   */
  public async updateStatus({ params, auth, request, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    const employee = await this.employeesService.findForTeam(user, Number(params.id))
    const { status } = await request.validateUsing(updateEmployeeStatusValidator)
    await this.employeesService.changeTrackingStatus(employee, status)

    session.flash('success', 'Statut mis à jour.')
    return response.redirect().back()
  }

  /**
   * Inertia form: archive an employee (reversible, nothing is deleted).
   * POST /dashboard/conseiller/employees/:id/archive
   */
  public async archive({ params, auth, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    const employee = await this.employeesService.findForTeam(user, Number(params.id))
    await this.employeesService.archive(employee)

    session.flash('success', 'Candidat archivé.')
    return response.redirect().back()
  }

  /**
   * Inertia form: bring an archived employee back.
   * POST /dashboard/conseiller/employees/:id/restore
   */
  public async restore({ params, auth, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    const employee = await this.employeesService.findForTeam(user, Number(params.id))
    await this.employeesService.restore(employee)

    session.flash('success', 'Candidat restauré.')
    return response.redirect().back()
  }

  /**
   * Inertia form: create employee (and user + onboarding link) then redirect with flash.
   */
  public async storeFromDashboard({ auth, request, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    const payload = await request.validateUsing(createEmployeeValidator)
    await this.employeesService.create(
      {
        organizationId: user.organizationId,
        advisorId: user.id,
        ...payload,
      },
      { sendInvite: true }
    )

    session.flash('success', 'Candidat ajouté. Un lien d’activation a été envoyé par email.')
    return response.redirect('/dashboard/conseiller/employees')
  }

  /**
   * Inertia form: update employee then redirect with flash.
   */
  public async updateFromDashboard({ params, auth, request, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    const payload = await request.validateUsing(updateEmployeeValidator)

    const employeeQuery = Employee.query()
      .where('id', Number(params.id))
      .where(teamEmployeeScope(user))
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('experiences')
      .preload('educations')
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))

    const employee = await employeeQuery.firstOrFail()

    this.employeesService.applyUpdate(employee, payload)
    await employee.save()

    session.flash('success', 'Candidat mis à jour.')
    return response.redirect(`/dashboard/conseiller/employees/${params.id}`)
  }

  /**
   * Inertia page: list employees for dashboard (shared data).
   */
  public async indexDashboard(ctx: HttpContext) {
    const user = ctx.auth.user
    if (!user) {
      return ctx.response.unauthorized()
    }

    const params = parseEmployeeListParams(ctx.request.qs())
    const { items, pagination, showsAdvisor } = await this.employeesService.listForTeam(
      user,
      params
    )

    return (ctx.inertia as any).render('dashboard/conseiller/employees/List', {
      employees: items,
      pagination,
      filters: {
        search: params.search,
        status: params.status ?? 'all',
        // `null` : pas de filtre par conseiller pour ce rôle (#230).
        advisor: showsAdvisor ? (params.advisor ?? 'all') : null,
      },
    })
  }

  /**
   * Inertia page: employee profile (read-only view of identity, summary, experiences, educations, skills).
   */
  public async showProfileDashboard(ctx: HttpContext) {
    const user = ctx.auth.user
    if (!user) {
      return ctx.response.unauthorized()
    }

    const employeeIdFromParam = ctx.params.id ? Number(ctx.params.id) : null

    const employeeQuery = Employee.query()
      .where(teamEmployeeScope(user))
      .if(employeeIdFromParam !== null, (q) => q.where('id', employeeIdFromParam!))
      .if(employeeIdFromParam === null, (q) => q.where('userId', user.id))
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('experiences')
      .preload('educations')
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))

    const [employee, availableSkills] = await Promise.all([
      employeeQuery.firstOrFail(),
      Skill.query()
        .where((query) => {
          query.where('organizationId', user.organizationId).orWhereNull('organizationId')
        })
        .whereNull('deletedAt')
        .orderBy('name', 'asc'),
    ])
    const sharedNotes = await Note.query()
      .where('employeeId', employee.id)
      .where('visibility', 'shared')
      .preload('author')
      .orderBy('createdAt', 'desc')

    // #101 : sur son propre profil, un particulier non payé ne reçoit pas les
    // résultats réservés au forfait ; les conseillers voient tout.
    const data =
      employeeIdFromParam === null && user.role === USERS_ROLES.EMPLOYEE
        ? redactEmployeePayload(
            mapEmployeeForCandidate(employee),
            await this.exerciseAccess.resolve(employee)
          )
        : mapEmployee(employee)
    const documents = await this.candidateDocuments.list(employee, user)

    return (ctx.inertia as any).render('dashboard/employee/profile/Home', {
      employeeId: employee.id,
      employee: data,
      documents,
      documentsBaseUrl:
        employeeIdFromParam === null ? CANDIDATE_DOCUMENTS_URL : advisorDocumentsUrl(employee.id),
      // Droits RGPD en libre-service (#70) : seulement sur son propre profil.
      dataRights:
        employeeIdFromParam === null
          ? ({
              erasureRequestedAt: employee.erasureRequestedAt?.toISO() ?? null,
            } satisfies CandidateDataRights)
          : null,
      // Changement d'adresse en attente de confirmation : seulement sur son propre profil.
      pendingEmail:
        employeeIdFromParam === null ? await this.emailVerification.pendingEmailFor(user) : null,
      notes: sharedNotes.map((note) => ({
        id: note.id,
        content: note.content,
        visibility: note.visibility,
        supportPlanStepId: note.supportPlanStepId,
        exerciseResultId: note.exerciseResultId,
        authorId: note.authorId,
        authorName: note.author?.name ?? 'Unknown',
        createdAt: note.createdAt.toISO(),
        updatedAt: note.updatedAt.toISO(),
        canEdit: false,
      })),
      availableSkills: availableSkills.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
      })),
    })
  }

  /**
   * Download dossier ZIP (profil + results) for the given employee.
   * Same access rules as showDashboard: `teamEmployeeScope`.
   */
  public async downloadDossier(ctx: HttpContext) {
    const user = ctx.auth.user
    if (!user) {
      return ctx.response.unauthorized()
    }

    const employee = await Employee.query()
      .where('id', Number(ctx.params.id))
      .where(teamEmployeeScope(user))
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('experiences')
      .preload('educations')
      .preload('exerciseResults')
      .first()

    if (!employee) {
      return ctx.response.notFound()
    }

    const filename = dossierZipFilename(employee.name)
    ctx.response.header('Content-Type', 'application/zip')
    ctx.response.header('Content-Disposition', `attachment; filename="${filename}"`)
    const archive = await buildDossierArchive(employee)
    ctx.response.stream(archive)
  }

  /**
   * Inertia page: employee detail for dashboard.
   */
  public async showDashboard(ctx: HttpContext) {
    const user = ctx.auth.user
    if (!user) {
      return ctx.response.unauthorized()
    }

    const employeeQuery = Employee.query()
      .where('id', Number(ctx.params.id))
      .where(teamEmployeeScope(user))
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('experiences')
      .preload('educations')
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))

    const employee = await employeeQuery.firstOrFail()
    const notes = await this.notes.listForTeam(user, employee.id)
    const data = mapEmployee(employee)

    return (ctx.inertia as any).render('dashboard/conseiller/employees/Detail', {
      employeeId: String(employee.id),
      employee: data,
      notes: notes.map((note) => mapNoteForTeam(note, user.id)),
      advisorAssignment: await this.assignments.viewFor(user, employee),
      canManagePlan: canManageSupportPlan(user, employee),
      // #218 : exercices que le forfait n'ouvre pas encore à un particulier.
      exerciseAccess: isB2cAccount(employee.accountType)
        ? await this.exerciseAccess.resolve(employee)
        : null,
    })
  }

  /**
   * Inertia page: step detail for advisor dashboard (feuille de route).
   */
  public async showStepDetail(ctx: HttpContext) {
    const user = ctx.auth.getUserOrFail()
    const { employee, step, results, notes } = await this.stepDetails.forTeam(
      user,
      Number(ctx.params.id),
      Number(ctx.params.stepId)
    )

    return (ctx.inertia as any).render('dashboard/conseiller/employees/StepDetail', {
      employeeId: String(employee.id),
      employeeName: employee.name,
      step: mapSupportPlanStep(step),
      results: results.map(mapExerciseResult),
      notes: notes.map((note) => mapNoteForTeam(note, user.id)),
    })
  }

  /**
   * Inertia page: step detail for candidat dashboard (ma feuille de route).
   */
  public async showStepDetailCandidat(ctx: HttpContext) {
    const { employee, step, results } = await this.stepDetails.forCandidate(
      ctx.auth.getUserOrFail(),
      Number(ctx.params.stepId)
    )

    // #101 : un expert peut assigner une étape à un particulier ; ses résultats
    // restent verrouillés tant que le forfait n'est pas réglé.
    const access = await this.exerciseAccess.resolve(employee)

    return (ctx.inertia as any).render('dashboard/candidat/StepDetail', {
      step: mapSupportPlanStepForCandidate(step),
      results: redactExerciseResults(results.map(mapExerciseResult), access),
      exerciseAccess: access,
    })
  }
}
