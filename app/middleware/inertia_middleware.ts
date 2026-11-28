import app from '@adonisjs/core/services/app'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import BaseInertiaMiddleware from '@adonisjs/inertia/inertia_middleware'
import billingConfig from '#config/billing'
import Employee from '#models/employee'
import { AdvisorHomeService } from '#services/advisor_home_service'
import Organization from '#models/organization'
import { NOTIFICATION_STATUSES } from '#shared/constants/notifications'
import { PLATFORM_TEAM_ROLES } from '#shared/constants/roles'
import { EntitlementsService } from '#services/entitlements_service'
import { IMPERSONATOR_SESSION_KEY, ImpersonationService } from '#services/impersonation_service'
import { NotificationService } from '#services/notification_service'
import { isConseillerDashboardRole, receivesNotifications } from '#shared/helpers/roles'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { BillingInfo } from '#shared/types/billing/billing'
import config from '@adonisjs/core/services/config'
import type { JSONDataTypes } from '@adonisjs/core/types/transformers'

export default class InertiaMiddleware extends BaseInertiaMiddleware {
  async share(ctx: HttpContext) {
    const { session, auth } = ctx as Partial<HttpContext>
    const request = ctx.request as typeof ctx.request & { csrfToken?: string }
    const user = auth?.user
    const candidate = user ? await this.candidateFor(user) : null
    const userDto =
      user === undefined
        ? undefined
        : {
            id: user.id,
            organizationId: user.organizationId,
            email: user.email,
            name: user.name,
            role: user.role,
            accountType: candidate?.accountType ?? null,
            // Bandeau de vérification d'e-mail des particuliers (#98).
            emailVerified: Boolean(user.emailVerifiedAt),
            // Messagerie expert (chat candidat ↔ expert) : réservée à l'équipe de la plateforme.
            isPlatformTeam: await this.isPlatformTeamMember(user),
          }
    const entitlements = await app.container.make(EntitlementsService)
    const entitlement = candidate ? await entitlements.forEmployee(candidate) : null

    // Prise d'identité en cours (#143) : bandeau « Revenir à mon compte ».
    const impersonation = user
      ? await new ImpersonationService().bannerFor(session?.get(IMPERSONATOR_SESSION_KEY), user)
      : null

    // Props paresseuses (#176) : fonctions évaluées lors d'une visite complète
    // seulement. Un rechargement partiel (`only: [...]`, brouillons, chat,
    // listes) ne les recalcule pas et le client garde leur dernière valeur.
    const recentNotifications = memoize(() =>
      user && receivesNotifications(user.role)
        ? new NotificationService().getRecentForUser(user.id, 20)
        : Promise.resolve([])
    )
    const advisorHome = await app.container.make(AdvisorHomeService)

    return {
      errors: ctx.inertia.always(this.getValidationErrors(ctx)),
      flash: ctx.inertia.always({
        error: session?.flashMessages.get('error'),
        success: session?.flashMessages.get('success'),
      }),
      user: ctx.inertia.always(userDto),
      // Droits d'accès aux résultats du candidat (#94), absents hors espace candidat :
      // `inertia.always()` refuse `null`, et la prop doit survivre aux rechargements partiels.
      ...(entitlement ? { entitlement: ctx.inertia.always(entitlement) } : {}),
      ...(impersonation ? { impersonation: ctx.inertia.always(impersonation) } : {}),
      // Barre latérale de l'espace conseiller (ex-prop `employees`, #176) : bornée,
      // trois colonnes, jamais d'e-mail ni de note privée ; absente ailleurs.
      ...(user && isConseillerDashboardRole(user.role)
        ? { sidebarEmployees: lazy(() => advisorHome.sidebarFor(user)) }
        : {}),
      csrfToken: request.csrfToken,
      notifications: lazy(recentNotifications),
      unreadNotificationsCount: async () => {
        const recent = await recentNotifications()
        return recent.filter((n) => n.status === NOTIFICATION_STATUSES.UNREAD).length
      },
      // Masquent les liens d'inscription quand /auth/register ou /inscription est fermé.
      registrationEnabled: config.get<boolean>('registration.enabled'),
      b2cRegistrationEnabled: config.get<boolean>('registration.candidateEnabled'),
      // Forfait particuliers (#101) : prix affiché et « Bientôt disponible » tant que
      // `STRIPE_ENABLED` est faux. Lu à chaque requête, comme `entitlement`.
      billing: ctx.inertia.always({
        paymentsEnabled: billingConfig.paymentsEnabled,
        resultsPriceCents: billingConfig.resultsPriceCents,
        currency: billingConfig.currency,
      } satisfies BillingInfo),
    }
  }

  /**
   * Fiche du candidat connecté (#92, #94) : son type de compte (`b2b` | `b2c`)
   * et ses droits d'accès alimentent les pages candidat. `null` pour les
   * autres rôles et pour un `employee` sans fiche (onboarding en cours).
   */
  private async candidateFor(user: { id: number; role: string }): Promise<Employee | null> {
    if (user.role !== USERS_ROLES.EMPLOYEE) return null
    return Employee.query().where('userId', user.id).first()
  }

  /** Rôle de l'équipe d'experts dans l'organisation plateforme (comme `ChatService.canSubscribe`). */
  private async isPlatformTeamMember(user: {
    role: string
    organizationId: number
  }): Promise<boolean> {
    if (!(PLATFORM_TEAM_ROLES as readonly string[]).includes(user.role)) return false
    const platform = await Organization.query()
      .where('id', user.organizationId)
      .where('isPlatform', true)
      .first()
    return platform !== null
  }

  async handle(ctx: HttpContext, next: NextFn) {
    await this.init(ctx)
    const output = await next()
    this.dispose(ctx)
    return output
  }
}

/** Évalue `compute` au plus une fois, au premier appel (props paresseuses partagées). */
function memoize<T>(compute: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined
  return () => (pending ??= compute())
}

/**
 * Prop paresseuse typée : une interface TypeScript (`SidebarEmployees`,
 * `SerializedNotification`) n'a pas la signature d'index de `JSONDataTypes`,
 * bien que sérialisable telle quelle.
 */
function lazy<T>(compute: () => Promise<T>): () => Promise<JSONDataTypes> {
  return compute as unknown as () => Promise<JSONDataTypes>
}
