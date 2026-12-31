import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import DomainException from '#exceptions/domain_exception'
import EmailAlreadyUsedException from '#exceptions/email_already_used_exception'
import InvalidCredentialsException from '#exceptions/invalid_credentials_exception'
import OrganizationNameAlreadyUsedException from '#exceptions/organization_name_already_used_exception'
import { reportError } from '#services/error_tracking_service'
import { RATE_LIMIT_ERROR_KEY } from '#shared/helpers/rate_limit'
import { wantsPage } from '#utils/forbidden_response'
import { Exception } from '@adonisjs/core/exceptions'
import app from '@adonisjs/core/services/app'
import { errors as limiterErrors } from '@adonisjs/limiter'
import { HttpContext, ExceptionHandler } from '@adonisjs/core/http'
import type { StatusPageRange, StatusPageRenderer } from '@adonisjs/core/types/http'

const DOMAIN_EXCEPTIONS = [
  DomainException,
  EmailAlreadyUsedException,
  OrganizationNameAlreadyUsedException,
  InvalidCredentialsException,
]

/** Champs jamais renvoyés en flash avec les anciennes valeurs d'un formulaire. */
const UNFLASHED_INPUTS = [
  '_csrf',
  '_method',
  'password',
  'password_confirmation',
  'current_password',
]

/** Sans i18n, AdonisJS affiche ces deux erreurs en anglais sur la page de connexion. */
const SESSION_MESSAGES = new Map([
  ['E_UNAUTHORIZED_ACCESS', 'Connectez-vous pour continuer.'],
  ['E_BAD_CSRF_TOKEN', 'Votre session a expiré. Recommencez votre action.'],
])

function isDomainException(
  error: unknown
): error is InstanceType<(typeof DOMAIN_EXCEPTIONS)[number]> {
  return DOMAIN_EXCEPTIONS.some((C) => error instanceof C)
}

export default class HttpExceptionHandler extends ExceptionHandler {
  /**
   * In debug mode, the exception handler will display verbose errors
   * with pretty printed stack traces.
   */
  protected debug = !app.inProduction

  /**
   * Status pages are used to display a custom HTML pages for certain error
   * codes. You might want to enable them in production only, but feel
   * free to enable them in development as well.
   */
  protected renderStatusPages = app.inProduction

  /**
   * Erreurs métier attendues : ne pas envoyer aux services de monitoring.
   */
  protected ignoreCodes = [
    'E_EMAIL_ALREADY_USED',
    'E_ORGANIZATION_NAME_ALREADY_USED',
    'E_INVALID_CREDENTIALS',
    'E_DOMAIN_ERROR',
    'E_NOTE_NOT_FOUND',
    'E_NOTE_FORBIDDEN',
    'E_NOTE_LINKED_RESOURCE_NOT_FOUND',
    'E_MEDIA_NOT_FOUND',
    'E_MEDIA_LIMIT_REACHED',
    'E_MEDIA_FORBIDDEN',
    'E_PDF_EXPORT_NOT_FOUND',
    'E_PDF_EXPORT_NOT_READY',
    'E_PDF_EXPORT_NOT_FAILED',
    'E_PDF_EXPORT_IN_PROGRESS',
    'E_EMPLOYEE_NOT_FOUND',
    'E_EMPLOYEE_ALREADY_ONBOARDED',
    'E_EMPLOYEE_ARCHIVED',
    'E_EMPLOYEE_STATUS_LOCKED',
    'E_EXERCISE_RESULT_NOT_FOUND',
    'E_TARGET_NOT_FOUND',
    'E_EXERCISE_ALREADY_COMPLETED',
    'E_QUALITATIVE_ANALYSIS_NOT_RETRYABLE',
    'E_QUALITATIVE_ANALYSIS_IN_PROGRESS',
    'E_QUALITATIVE_ANALYSIS_UNAVAILABLE',
    'E_SUPER_ADMIN_USER_NOT_FOUND',
    'E_SUPER_ADMIN_ROLE_LOCKED',
    'E_INVALID_CURRENT_PASSWORD',
    'E_INVALID_PASSWORD_RESET_TOKEN',
    'E_CANDIDATE_PROFILE_NOT_FOUND',
    'E_ERASURE_ALREADY_REQUESTED',
    'E_PLATFORM_ORGANIZATION_MISSING',
    'E_RESULTS_LOCKED',
    'E_PAYMENT_NOT_FOUND',
    'E_ENTITLEMENT_ALREADY_GRANTED',
    'E_EMAIL_ALREADY_VERIFIED',
    'E_EMAIL_CHANGE_CONFLICT',
    'E_EMAIL_CHANGE_LINK_NOT_SENT',
    'E_IMPERSONATION_NOT_ALLOWED',
    'E_NOT_IMPERSONATING',
    'E_EMAIL_NOT_VERIFIED',
    'E_EXPERT_REQUEST_NOT_AVAILABLE',
    'E_EXPERT_REQUEST_REQUIRES_PAYMENT',
    'E_EXPERT_REQUEST_ALREADY_PENDING',
    'E_EXPERT_REQUEST_NOT_FOUND',
    'E_EXPERT_REQUEST_NOT_PENDING',
    'E_EXPERT_NOT_ELIGIBLE',
    'E_EXPERT_ALREADY_ASSIGNED',
    'E_EXPERT_ASSIGNMENT_CHANGED',
    'E_EXPERT_REQUEST_ACCESS_REVOKED',
    'E_CHAT_CONVERSATION_NOT_FOUND',
    'E_CHAT_FORBIDDEN',
    'E_CHAT_CONVERSATION_FOLLOWS_RECORD',
    'E_CHAT_MESSAGE_EMPTY',
    'E_PAYMENTS_DISABLED',
    'E_PAYMENT_GATEWAY_NOT_CONFIGURED',
    'E_CHECKOUT_SESSION_NOT_FOUND',
    'E_CHECKOUT_PROCESSING',
    'E_CHECKOUT_STARTING',
    'E_INVALID_STRIPE_SIGNATURE',
    'E_ORGANIZATION_NOT_FOUND',
    'E_SUPER_ADMIN_USER_LOCKED',
    'E_SUPER_ADMIN_USER_HAS_DATA',
    'E_ACCOUNT_DISABLED',
    'E_CANDIDATE_ARCHIVED',
    'E_CONTACT_REQUEST_NOT_FOUND',
    'E_SKILL_NOT_FOUND',
    'E_SKILL_ALREADY_EXISTS',
    'E_SKILL_IN_USE',
    'E_TEAM_MEMBER_NOT_FOUND',
    'E_TEAM_MEMBER_LOCKED',
    'E_TEAM_REASSIGN_TARGET_INVALID',
    'E_ADVISOR_LICENSE_LIMIT',
    'E_CANDIDATE_LICENSE_LIMIT',
    'E_SUPPORT_PLAN_STEP_NOT_FOUND',
    'E_SUPPORT_PLAN_STEP_INVALID_DATE',
    'E_SUPPORT_PLAN_STEP_COMPLETION_COMPUTED',
    'E_APPOINTMENT_NOT_SCHEDULED',
    'E_APPOINTMENT_NOT_STARTED',
    'E_APPOINTMENT_STATUS_CONFLICT',
    'E_PLATFORM_ORGANIZATION_LOCKED',
    'E_ORGANIZATION_NOT_EMPTY',
    'E_ORGANIZATION_SLUG_ALREADY_USED',
    'E_ORGANIZATION_SLUG_INVALID',
  ]

  /**
   * Status pages is a collection of error code range and a callback
   * to return the HTML contents to send as a response.
   */
  protected statusPages: Record<StatusPageRange, StatusPageRenderer> = {
    '403': (_error, { inertia }) => inertia.render('errors/forbidden', {}),
    '404': (error, { inertia }) => inertia.render('errors/not_found', { error }),
    '429': (_error, { inertia }) => inertia.render('errors/too_many_requests', {}),
    '500..599': (error, { inertia }) => inertia.render('errors/server_error', { error }),
  }

  /**
   * Domain exceptions (auth, validation métier) : en requête Inertia on fait
   * flash + redirect back, plus l'erreur sous le champ si l'exception en
   * désigne un (`field`) ; en JSON on renvoie status + message. `withQs()` :
   * sans lui, `back()` perd `?search=&page=` et une liste filtrée se vide de son filtre.
   */
  async handle(error: unknown, ctx: HttpContext) {
    if (
      error instanceof CandidateProfileNotFoundError &&
      ctx.request.method() === 'GET' &&
      wantsPage(ctx)
    ) {
      return this.renderMissingCandidateProfile(error, ctx)
    }
    if (isDomainException(error)) {
      const message = error.message
      const status = (error as { status?: number }).status ?? 400
      if (ctx.request.header('x-inertia') === 'true') {
        ctx.session.flash('error', message)
        const field = error instanceof DomainException ? error.field : undefined
        if (field) ctx.session.flash('inputErrorsBag', { [field]: [message] })
        return ctx.response.redirect().withQs().back()
      }
      return ctx.response.status(status).json({ message })
    }
    if (
      error instanceof limiterErrors.E_TOO_MANY_REQUESTS &&
      ctx.request.header('x-inertia') === 'true'
    ) {
      return this.handleInertiaThrottle(error, ctx)
    }
    if (error instanceof Exception) {
      error.message = SESSION_MESSAGES.get(error.code ?? '') ?? error.message
    }
    return super.handle(error, ctx)
  }

  /**
   * Compte candidat sans fiche (#226) : une page, pas un retour en arrière. Tout
   * l'espace candidat lève cette erreur : rediriger bouclerait.
   */
  private async renderMissingCandidateProfile(
    error: CandidateProfileNotFoundError,
    ctx: HttpContext
  ) {
    const page = await ctx.inertia.render('errors/candidate_profile_missing', {})
    return ctx.response.status(error.status).send(page)
  }

  /**
   * Erreur de validation d'un formulaire HTML classique : le module session
   * garde la saisie en flash, hors `password`. `current_password` en est exclu
   * lui aussi. Une requête Inertia ne garde aucune saisie.
   */
  async renderValidationErrorAsHTML(error: any, ctx: HttpContext) {
    await super.renderValidationErrorAsHTML(error, ctx)
    if (ctx.session && ctx.request.header('x-inertia') !== 'true') {
      ctx.session.flashExcept(UNFLASHED_INPUTS)
    }
  }

  /**
   * Rate limiting (`start/limiter.ts`) sur une requête Inertia : un 429 brut
   * s'afficherait dans une modale. On garde les en-têtes `Retry-After` /
   * `X-RateLimit-*`, on flashe le message (bandeau de la page) et une erreur de
   * formulaire (`useForm` échoue au lieu de passer en `wasSuccessful`), puis
   * redirect back. Hors Inertia, l'exception répond elle-même 429.
   */
  private handleInertiaThrottle(
    error: InstanceType<typeof limiterErrors.E_TOO_MANY_REQUESTS>,
    ctx: HttpContext
  ) {
    const message = error.getResponseMessage(ctx)
    for (const [name, value] of Object.entries(error.getDefaultHeaders())) {
      ctx.response.header(name, value)
    }
    ctx.session.flash('error', message)
    ctx.session.flash('inputErrorsBag', { [RATE_LIMIT_ERROR_KEY]: message })
    // 303 : l'upgrade 302 → 303 du middleware Inertia ne s'applique pas ici.
    return ctx.response.redirect().status(303).withQs().back()
  }

  /**
   * Log (parent), puis envoi au suivi des erreurs (`#services/error_tracking_service`)
   * des seules erreurs serveur : les 4xx et les erreurs métier ignorées
   * (`ignoreCodes`, `ignoreStatuses`…) restent dans les logs. L'utilisateur
   * n'est transmis que par son id.
   *
   * @note You should not attempt to send a response from this method.
   */
  async report(error: unknown, ctx: HttpContext) {
    await super.report(error, ctx)

    const httpError = this.toHttpError(error)
    if (!this.shouldReport(httpError) || httpError.status < 500) return

    reportError(error, {
      userId: ctx.auth?.user?.id ?? null,
      tags: { method: ctx.request.method(), route: ctx.route?.pattern ?? 'unknown' },
      extra: { status: httpError.status },
    })
  }
}
