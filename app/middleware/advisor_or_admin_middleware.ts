import { denyAccess } from '#utils/forbidden_response'
import { isConseillerDashboardRole } from '#shared/helpers/roles'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

export type AdvisorOrAdminOptions = {
  /**
   * `false` : réserve la route à l'équipe du cabinet (advisor, admin), sans
   * l'expert de la plateforme — ex. plan d'accompagnement (#181). `true` par défaut.
   */
  allowExpert?: boolean
}

/**
 * Restricts access to the conseiller dashboard roles: advisor, admin and expert
 * (super admin excluded: dedicated area). Must be used after auth middleware.
 */
export default class AdvisorOrAdminMiddleware {
  async handle(ctx: HttpContext, next: NextFn, options: AdvisorOrAdminOptions = {}) {
    const role = ctx.auth.user?.role
    const expertRefused = options.allowExpert === false && role === USERS_ROLES.EXPERT
    if (!isConseillerDashboardRole(role) || expertRefused) {
      return denyAccess(ctx, 'Accès réservé aux conseillers.')
    }
    return next()
  }
}
