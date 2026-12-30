import { CandidateArchivedError } from '#exceptions/auth_errors'
import { EmailVerificationService } from '#services/email_verification_service'
import { dashboardHomeFor } from '#shared/helpers/roles'
import type { EmailVerificationOutcome } from '#shared/types/auth/email_change'
import { candidatEmailChangeValidator } from '#validators/profile/candidat_email_change_validator'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

export const EMAIL_VERIFIED_MESSAGE = 'Votre adresse e-mail est confirmée.'
export const EMAIL_VERIFICATION_INVALID_MESSAGE =
  'Ce lien de confirmation est invalide ou a expiré. Demandez-en un nouveau depuis votre espace.'
export const EMAIL_VERIFICATION_SENT_MESSAGE =
  'Un nouveau lien de confirmation vient de vous être envoyé par e-mail.'
export const EMAIL_CHANGED_MESSAGE = 'Votre nouvelle adresse e-mail est confirmée.'
export const EMAIL_CHANGE_CANCELED_MESSAGE =
  'Demande de changement d’adresse annulée : votre adresse actuelle est conservée.'
export const EMAIL_CHANGE_TAKEN_MESSAGE =
  'Cette adresse e-mail est déjà utilisée par un autre compte : votre adresse n’a pas changé.'
export const EMAIL_CHANGE_UNCHANGED_MESSAGE = 'Cette adresse est déjà celle de votre compte.'

/** Demande enregistrée : l'adresse ne change qu'au clic sur le lien envoyé. */
export function emailChangeRequestedMessage(pendingEmail: string): string {
  return `Un lien de confirmation a été envoyé à ${pendingEmail} : votre adresse changera après votre clic.`
}

const VERIFY_FLASHES: Record<EmailVerificationOutcome, ['success' | 'error', string]> = {
  verified: ['success', EMAIL_VERIFIED_MESSAGE],
  email_changed: ['success', EMAIL_CHANGED_MESSAGE],
  email_taken: ['error', EMAIL_CHANGE_TAKEN_MESSAGE],
  archived: ['error', new CandidateArchivedError().message],
  invalid: ['error', EMAIL_VERIFICATION_INVALID_MESSAGE],
}

/**
 * Vérification d'e-mail des particuliers (#98) : lien cliqué depuis la boîte
 * mail, et renvoi du lien depuis l'espace candidat. Le même lien confirme une
 * nouvelle adresse (#143), demandée par le conseiller ou par le candidat.
 */
@inject()
export default class EmailVerificationController {
  constructor(private emailVerification: EmailVerificationService) {}

  /**
   * GET /auth/verify-email/:token — invité ou connecté (`silentAuth`). Le
   * message est flashé vers la destination finale, jamais vers `/dashboard`
   * dont la redirection le perdrait.
   */
  public async verify({ params, auth, response, session }: HttpContext) {
    const { outcome } = await this.emailVerification.verify(String(params.token))

    session.flash(...VERIFY_FLASHES[outcome])
    return response.redirect(destinationFor(auth.user))
  }

  /** POST /dashboard/candidat/email-verification/resend — candidat connecté. */
  public async resend({ auth, response, session }: HttpContext) {
    await this.emailVerification.resend(auth.getUserOrFail())

    session.flash('success', EMAIL_VERIFICATION_SENT_MESSAGE)
    return response.redirect().back()
  }

  /**
   * POST /dashboard/candidat/profile/email-change — candidat connecté.
   * L'adresse ne change qu'au clic sur le lien envoyé à la nouvelle ; la
   * demande exige le mot de passe actuel.
   */
  public async requestChange({ auth, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(candidatEmailChangeValidator)
    const pendingEmail = await this.emailVerification.requestEmailChange(auth.getUserOrFail(), {
      email: payload.email,
      currentPassword: payload.current_password,
    })

    if (pendingEmail) {
      session.flash('success', emailChangeRequestedMessage(pendingEmail))
    } else {
      session.flash('error', EMAIL_CHANGE_UNCHANGED_MESSAGE)
      // Sous le champ aussi : sans erreur de champ, `useForm` tient l'envoi pour réussi.
      session.flash('inputErrorsBag', { email: [EMAIL_CHANGE_UNCHANGED_MESSAGE] })
    }
    return response.redirect().back()
  }

  /**
   * DELETE /dashboard/conseiller/profile/email-change (#143) et
   * DELETE /dashboard/candidat/profile/email-change — annule la demande en cours.
   */
  public async cancelChange({ auth, response, session }: HttpContext) {
    await this.emailVerification.cancelEmailChange(auth.getUserOrFail())

    session.flash('success', EMAIL_CHANGE_CANCELED_MESSAGE)
    return response.redirect().back()
  }
}

function destinationFor(user: { role: string } | undefined): string {
  return user ? dashboardHomeFor(user.role) : '/auth/login'
}
