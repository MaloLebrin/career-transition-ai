import LogExerciseUsageExport from '#jobs/log_exercise_usage_export'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { SuperAdminB2cService } from '#services/super_admin_b2c_service'
import { SuperAdminExerciseUsageService } from '#services/super_admin_exercise_usage_service'
import { SuperAdminOrganizationsService } from '#services/super_admin_organizations_service'
import { SuperAdminUsersService } from '#services/super_admin_users_service'
import {
  parseExerciseUsageParams,
  parseOrganizationListParams,
  parseUserListParams,
} from '#shared/helpers/super_admin/list_params'
import { createOrganizationValidator } from '#validators/organization/organization_create_validator'
import { superAdminUpdateOrganizationValidator } from '#validators/super_admin/update_organization_validator'
import { superAdminUpdateUserValidator } from '#validators/super_admin/update_user_validator'
import { createPlatformUserValidator } from '#validators/super_admin/create_platform_user_validator'
import { updateUserRoleValidator } from '#validators/super_admin/update_user_role_validator'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import { DateTime } from 'luxon'

/** Période par défaut de l'usage des exercices : les 30 derniers jours. */
function defaultUsagePeriod() {
  const today = DateTime.now()
  return { from: today.minus({ days: 30 }).toISODate()!, to: today.toISODate()! }
}

@inject()
export default class SuperAdminController {
  constructor(
    private superAdminOrganizationsService: SuperAdminOrganizationsService,
    private superAdminUsersService: SuperAdminUsersService,
    private platformOrganizationService: PlatformOrganizationService,
    private superAdminB2cService: SuperAdminB2cService,
    private exerciseUsageService: SuperAdminExerciseUsageService = new SuperAdminExerciseUsageService()
  ) {}
  /**
   * Inertia page: super admin home with global metrics (#107 : B2C inclus).
   */
  public async home({ inertia }: HttpContext) {
    const stats = await this.superAdminB2cService.homeStats()

    logger.info('Super admin home', { stats: JSON.stringify(stats) })

    return inertia.render('dashboard/admin/home/Home', { stats })
  }

  /**
   * Inertia page: list client organizations with basic aggregates.
   * Excludes the platform organization (`organizations.is_platform`, #92).
   */
  public async organizations({ inertia, request }: HttpContext) {
    const platformOrganizationId = await this.platformOrganizationService.getId()
    const params = parseOrganizationListParams(request.qs())
    const { items, pagination } = await this.superAdminOrganizationsService.list(
      platformOrganizationId,
      params
    )

    return inertia.render('dashboard/admin/organizations/Index', {
      organizations: items,
      pagination,
      filters: { search: params.search, minEmployees: params.minEmployees ?? '' },
    })
  }

  /**
   * Inertia page: aggregated exercise usage per organization for a given period.
   */
  public async exerciseUsage({ inertia, request }: HttpContext) {
    const filters = parseExerciseUsageParams(request.qs(), defaultUsagePeriod())
    const [organizations, organizationsOptions] = await Promise.all([
      this.exerciseUsageService.byOrganization(filters),
      this.exerciseUsageService.organizationOptions(),
    ])

    return inertia.render('dashboard/admin/exercises/Usage', {
      filters,
      organizations,
      organizationsOptions,
    })
  }

  /**
   * CSV export: exercise usage per organization and type for a given period.
   */
  public async exerciseUsageExport({ auth, request, response }: HttpContext) {
    const { from, to, organizationId } = parseExerciseUsageParams(
      request.qs(),
      defaultUsagePeriod()
    )
    const rows = await this.exerciseUsageService.rows({ from, to, organizationId })

    await LogExerciseUsageExport.dispatch({
      userId: auth.getUserOrFail().id,
      from,
      to,
      organizationId,
    }).toQueue('analytics')

    response.header('content-type', 'text/csv; charset=utf-8')
    response.header(
      'content-disposition',
      `attachment; filename="exercises-usage-${from}-to-${to}.csv"`
    )
    return response.send(this.exerciseUsageService.toCsv(rows))
  }

  /**
   * Inertia page: list users with global filters and role overview.
   * Excludes users of the platform organization (`organizations.is_platform`, #92).
   */
  public async users({ inertia, request }: HttpContext) {
    const platformOrganizationId = await this.platformOrganizationService.getId()
    const params = parseUserListParams(request.qs())

    const [{ items, pagination }, organizations] = await Promise.all([
      this.superAdminUsersService.list(platformOrganizationId, params),
      // Options du sélecteur de la modale de création : toutes les organisations clientes.
      this.superAdminOrganizationsService.clientOptions(platformOrganizationId),
    ])

    return inertia.render('dashboard/admin/users/Index', {
      users: items,
      organizations,
      pagination,
      filters: { search: params.search, role: params.role ?? 'all' },
    })
  }

  /**
   * Inertia form: create a user in a client organization and send onboarding email.
   */
  public async storeUser({ request, response, session }: HttpContext) {
    const payload = await request.validateUsing(createPlatformUserValidator)

    await this.superAdminUsersService.createUserWithInvite({
      organizationId: payload.organizationId,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      platformOrganizationId: await this.platformOrganizationService.getId(),
    })

    session.flash('success', 'Utilisateur créé. Un email d’invitation a été envoyé.')
    return response.redirect('/dashboard/super-admin/users')
  }

  /**
   * Inertia form: resend set-password link for users who have not completed onboarding.
   */
  public async resendUserOnboarding({ params, response, session }: HttpContext) {
    const user = await this.superAdminUsersService.resendOnboardingInvitationById(Number(params.id))
    session.flash('success', `Lien d’invitation renvoyé à ${user.email}.`)
    return response.redirect().withQs().back()
  }

  /**
   * Inertia form: update a user's role from the Super Admin dashboard.
   */
  public async updateUserRole({ request, params, response, session, auth }: HttpContext) {
    const payload = await request.validateUsing(updateUserRoleValidator)
    const user = await this.superAdminUsersService.updateRole(
      auth.getUserOrFail(),
      Number(params.id),
      payload.role
    )

    session.flash('success', `Rôle mis à jour pour ${user.name}.`)
    return response.redirect().withQs().back()
  }

  /** GET /dashboard/super-admin/organizations/:id : fiche d'une organisation cliente. */
  public async showOrganization({ params, inertia }: HttpContext) {
    const platformOrganizationId = await this.platformOrganizationService.getId()
    const organization = await this.superAdminOrganizationsService.show(
      platformOrganizationId,
      Number(params.id)
    )
    return inertia.render('dashboard/admin/organizations/Show', { organization })
  }

  /** PUT /dashboard/super-admin/organizations/:id : renomme l'organisation. */
  public async updateOrganization({ params, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(superAdminUpdateOrganizationValidator)
    const id = Number(params.id)
    await this.superAdminOrganizationsService.update(
      await this.platformOrganizationService.getId(),
      id,
      payload
    )
    session.flash('success', 'Organisation mise à jour.')
    return response.redirect().withQs().back()
  }

  /** PUT /dashboard/super-admin/users/:id : nom et e-mail d'un utilisateur. */
  public async updateUser({ params, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(superAdminUpdateUserValidator)
    await this.superAdminUsersService.update(Number(params.id), payload)
    session.flash('success', 'Utilisateur mis à jour.')
    return response.redirect().withQs().back()
  }

  /** POST /dashboard/super-admin/users/:id/disable : désactive le compte (connexion refusée). */
  public async disableUser({ params, response, session, auth }: HttpContext) {
    const user = await this.superAdminUsersService.setDisabled(
      auth.getUserOrFail(),
      Number(params.id),
      true
    )
    session.flash('success', `Compte de ${user.name} désactivé.`)
    return response.redirect().withQs().back()
  }

  /** POST /dashboard/super-admin/users/:id/enable : réactive le compte. */
  public async enableUser({ params, response, session, auth }: HttpContext) {
    const user = await this.superAdminUsersService.setDisabled(
      auth.getUserOrFail(),
      Number(params.id),
      false
    )
    session.flash('success', `Compte de ${user.name} réactivé.`)
    return response.redirect().withQs().back()
  }

  /** DELETE /dashboard/super-admin/users/:id : supprime le compte (refusé s'il porte des données). */
  public async destroyUser({ params, response, session, auth }: HttpContext) {
    await this.superAdminUsersService.destroy(auth.getUserOrFail(), Number(params.id))
    session.flash('success', 'Utilisateur supprimé.')
    return response.redirect('/dashboard/super-admin/users')
  }

  /**
   * Inertia form: create a new organization from the Super Admin dashboard.
   */
  public async storeOrganization({ request, response, session }: HttpContext) {
    const payload = await request.validateUsing(createOrganizationValidator)

    await this.superAdminOrganizationsService.createOrganizationWithOwner({
      organizationName: payload.name,
      organizationSlug: payload.slug,
      ownerName: payload.ownerName,
      ownerEmail: payload.ownerEmail,
    })
    session.flash(
      'success',
      'Organisation créée. Email envoyé au propriétaire pour créer son mot de passe.'
    )
    return response.redirect('/dashboard/super-admin/organizations')
  }

  /**
   * Inertia form: delete an organization from the Super Admin dashboard.
   */
  public async destroyOrganization({ params, response, session }: HttpContext) {
    await this.superAdminOrganizationsService.destroy(Number(params.id))
    session.flash('success', 'Organisation supprimée.')
    return response.redirect('/dashboard/super-admin/organizations')
  }
}
