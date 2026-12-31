import { AccountDisabledError, CandidateArchivedError } from '#exceptions/auth_errors'
import type User from '#models/user'
import { CandidateArchiveService } from '#services/candidate_archive_service'
import { IMPERSONATOR_SESSION_KEY, isImpersonated } from '#services/impersonation_service'
import { UserActivityService } from '#services/user_activity_service'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import type { Authenticators } from '@adonisjs/auth/types'

/**
 * Auth middleware is used authenticate HTTP requests and deny
 * access to unauthenticated users.
 */
export default class AuthMiddleware {
  /**
   * The URL to redirect to, when authentication fails
   */
  redirectTo = '/auth/login'

  async handle(
    ctx: HttpContext,
    next: NextFn,
    options: {
      guards?: (keyof Authenticators)[]
    } = {}
  ) {
    await ctx.auth.authenticateUsing(options.guards, { loginRoute: this.redirectTo })

    const refusal = ctx.auth.user ? await this.refusalFor(ctx.auth.user) : null
    if (refusal) {
      await ctx.auth.use('web').logout()
      ctx.session.forget(IMPERSONATOR_SESSION_KEY)
      ctx.session.flash('error', refusal.message)
      return ctx.response.redirect(this.redirectTo)
    }
    if (ctx.auth.user) await this.recordActivity(ctx, ctx.auth.user)
    return next()
  }

  /** Une session ouverte compte comme activité (#195), sauf « en tant que » par un super admin. */
  private async recordActivity(ctx: HttpContext, user: User) {
    if (isImpersonated(ctx.session.get(IMPERSONATOR_SESSION_KEY), user.id)) return
    await new UserActivityService().recordVisit(user)
  }

  /**
   * Compte qui n'a plus le droit d'être connecté : désactivé (#73) ou candidat
   * archivé (#213). La session en cours est coupée à la première requête.
   */
  private async refusalFor(user: User) {
    if (user.disabledAt) return new AccountDisabledError()
    const archived = await new CandidateArchiveService().isAccessClosed(user)
    return archived ? new CandidateArchivedError() : null
  }
}
