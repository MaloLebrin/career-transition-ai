import { denyAccess } from '#utils/forbidden_response'
import { isConseillerDashboardRole } from '#shared/helpers/roles'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Restricts access to the conseiller dashboard roles: advisor, admin and expert
 * (super admin excluded: dedicated area). Must be used after auth middleware.
 */
export default class AdvisorOrAdminMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (!isConseillerDashboardRole(ctx.auth.user?.role)) {
      return denyAccess(ctx, 'Accès réservé aux conseillers.')
    }
    return next()
  }
}
