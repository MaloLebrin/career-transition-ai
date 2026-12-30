import { ResultsLockedError } from '#exceptions/billing_errors'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { EntitlementsService } from '#services/entitlements_service'
import { ACCOUNT_TYPES, EXERCISE_LOCK_REASONS } from '#shared/constants/b2c'
import type { CandidateSynthesisEmployee } from '#shared/types/employee_synthesis/candidate_view'
import type { HttpContext } from '@adonisjs/core/http'
import { updateSynthesisValidator } from '#validators/employee_synthesis/update_synthesis_validator'
import { inject } from '@adonisjs/core'

const SHARE_REQUIRED_MESSAGE = 'La synthèse doit être partagée avant génération PDF.'

@inject()
export default class EmployeeSynthesesController {
  constructor(
    private synthesisService: EmployeeSynthesisService,
    private candidateNotifications: CandidateNotificationsService,
    private entitlements: EntitlementsService
  ) {}

  /**
   * Advisor view (Inertia): synthesis + editable notes.
   * GET /dashboard/conseiller/employees/:id/synthesis
   */
  public async showAdvisor(ctx: HttpContext) {
    const user = ctx.auth.user!
    const employeeId = Number(ctx.params.id)

    const payload = await this.synthesisService.buildForAdvisor({
      organizationId: user.organizationId,
      employeeId,
      viewer: user,
    })

    return (ctx.inertia as any).render('dashboard/conseiller/employees/Synthesis', {
      employeeId: String(employeeId),
      employee: payload.employee,
      synthesis: payload.synthesis,
      latestCompletedByType: payload.latestCompletedByType,
      latestPdfJob: await this.synthesisService.findLatestPdfExport(
        { organizationId: user.organizationId },
        employeeId,
        payload.contentFingerprint
      ),
    })
  }

  /**
   * Advisor save (Inertia form): internal notes + shared comments + optional executive summary.
   * PUT /dashboard/conseiller/employees/:id/synthesis
   */
  public async updateAdvisor({ auth, params, request, response, session }: HttpContext) {
    const employee = await this.synthesisService.findTeamEmployee(
      auth.getUserOrFail(),
      Number(params.id)
    )
    const payload = await request.validateUsing(updateSynthesisValidator)
    await this.synthesisService.updateAdvisorContent(employee, payload)

    session.flash('success', 'Synthèse mise à jour.')
    return response.redirect().back()
  }

  /**
   * Advisor share/unshare (Inertia form).
   * POST /dashboard/conseiller/employees/:id/synthesis/share
   * POST /dashboard/conseiller/employees/:id/synthesis/unshare
   */
  public async share({ auth, params, response, session }: HttpContext) {
    const user = auth.getUserOrFail()
    const employee = await this.synthesisService.findTeamEmployee(user, Number(params.id))

    if (await this.synthesisService.share(employee, user)) {
      await this.candidateNotifications.synthesisShared(employee)
    }

    session.flash('success', 'Synthèse partagée au talent.')
    return response.redirect().back()
  }

  public async unshare({ auth, params, response, session }: HttpContext) {
    const employee = await this.synthesisService.findTeamEmployee(
      auth.getUserOrFail(),
      Number(params.id)
    )
    await this.synthesisService.unshare(employee)

    session.flash('success', 'Partage désactivé.')
    return response.redirect().back()
  }

  /**
   * Candidate view (Inertia): only shareable content.
   * GET /dashboard/candidat/synthesis
   *
   * B2B : visible une fois partagée par le conseiller. B2C (#101) : visible dès
   * que le forfait est réglé, verrouillée sinon (`lockedReason: 'payment'`) ; les
   * textes de l'expert valent `null` tant qu'elle n'est pas partagée.
   */
  public async showCandidate(ctx: HttpContext) {
    const user = ctx.auth.user!

    const employee = await this.synthesisService.getCandidateEmployee(user)
    const scope = { organizationId: user.organizationId, employeeId: employee.id }
    const synthesis = await this.synthesisService.findRow(scope)
    const entitlement = await this.entitlements.forEmployee(employee)

    if (!this.synthesisService.candidateCanView(employee, synthesis, entitlement)) {
      return (ctx.inertia as any).render('dashboard/candidat/Synthesis', {
        shared: false,
        lockedReason:
          employee.accountType === ACCOUNT_TYPES.B2C ? EXERCISE_LOCK_REASONS.PAYMENT : null,
        employeeId: String(employee.id),
        employee: null,
        synthesis: null,
        latestPdfJob: null,
      })
    }

    const {
      employee: profile,
      synthesis: content,
      contentFingerprint,
    } = await this.synthesisService.buildForCandidate(scope)
    const identity: CandidateSynthesisEmployee = {
      name: profile.name,
      currentRole: profile.currentRole,
    }

    return (ctx.inertia as any).render('dashboard/candidat/Synthesis', {
      shared: true,
      lockedReason: null,
      employeeId: String(employee.id),
      employee: identity,
      synthesis: content,
      latestPdfJob: await this.synthesisService.findLatestPdfExportForCandidate(
        user,
        employee,
        synthesis,
        contentFingerprint
      ),
    })
  }

  /**
   * Async PDF generation for advisor.
   * POST /dashboard/conseiller/employees/:id/synthesis/pdf
   */
  public async generateShareablePdfAdvisor(ctx: HttpContext) {
    const user = ctx.auth.user!

    // Fiche d'abord (périmètre de l'équipe, 404 sinon) : la synthèse et l'export
    // se rattachent à son organisation, pas à celle du demandeur (#174).
    const employee = await this.synthesisService.findTeamEmployee(user, Number(ctx.params.id))
    const synthesis = await this.synthesisService.findRow({
      organizationId: employee.organizationId,
      employeeId: employee.id,
    })

    if (!synthesis || synthesis.shareStatus !== EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED) {
      ctx.session.flash('error', SHARE_REQUIRED_MESSAGE)
      return ctx.response.redirect().back()
    }

    await this.synthesisService.requestPdfExport({ user, employee, advisorUserId: user.id })

    ctx.session.flash('success', 'Génération PDF lancée.')
    return ctx.response.redirect().back()
  }

  /**
   * Retry a failed PDF export.
   * POST /dashboard/conseiller/employees/:id/synthesis/pdf/:exportId/retry
   */
  public async retryPdfAdvisor({ auth, params, response, session }: HttpContext) {
    await this.synthesisService.retryFailedPdfExport(
      auth.user!,
      Number(params.id),
      Number(params.exportId)
    )

    session.flash('success', 'Génération PDF relancée.')
    return response.redirect().back()
  }

  /**
   * Delete a failed PDF export.
   * DELETE /dashboard/conseiller/employees/:id/synthesis/pdf/:exportId
   */
  public async destroyPdfAdvisor({ auth, params, response, session }: HttpContext) {
    await this.synthesisService.deleteFailedPdfExport(
      auth.user!,
      Number(params.id),
      Number(params.exportId)
    )

    session.flash('success', 'Export PDF supprimé.')
    return response.redirect().back()
  }

  /**
   * Async PDF generation for candidate.
   * POST /dashboard/candidat/synthesis/pdf
   *
   * B2B : seulement si la synthèse est partagée. B2C (#101) : réservé au
   * forfait (`ResultsLockedError`, 403), sans condition de partage ensuite.
   */
  public async generateShareablePdfCandidate(ctx: HttpContext) {
    const user = ctx.auth.user!

    const employee = await this.synthesisService.getCandidateEmployee(user)
    const synthesis = await this.synthesisService.findRow({
      organizationId: user.organizationId,
      employeeId: employee.id,
    })
    const entitlement = await this.entitlements.forEmployee(employee)

    if (!this.synthesisService.candidateCanView(employee, synthesis, entitlement)) {
      if (employee.accountType === ACCOUNT_TYPES.B2C) {
        throw new ResultsLockedError('La synthèse et son export PDF sont réservés au forfait.')
      }
      ctx.session.flash('error', SHARE_REQUIRED_MESSAGE)
      return ctx.response.redirect().back()
    }

    await this.synthesisService.requestPdfExport({
      user,
      employee,
      advisorUserId: employee.advisorId ?? null,
    })

    ctx.session.flash('success', 'Génération PDF lancée.')
    return ctx.response.redirect().back()
  }
}
