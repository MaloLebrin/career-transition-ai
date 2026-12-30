import { useForm } from '@inertiajs/react'
import { MailCheck } from 'lucide-react'
import React from 'react'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { CANDIDATE_EMAIL_CHANGE_ANCHOR } from '~/components/dashboard/employee/profile/identity/EmailChangeForm'
import AppLink from '~/components/ui/AppLink'
import { useAuth } from '~/hooks/use_auth'
import Button from '../ui/Button'

export const RESEND_EMAIL_VERIFICATION_URL = '/dashboard/candidat/email-verification/resend'
export const EDIT_EMAIL_URL = `/dashboard/candidat/profile#${CANDIDATE_EMAIL_CHANGE_ANCHOR}`

const EDIT_LABEL = 'La corriger'
const EDIT_CLASS = 'font-medium text-accent underline hover:text-ink'

interface EmailVerificationBannerProps {
  /** Nouvelle adresse déjà demandée, en attente de son lien. */
  pendingEmail?: string | null
  /** Correction sur place ; sans lui, un lien mène au profil. */
  onEditEmail?: () => void
}

/**
 * Bandeau de vérification d'e-mail (#98), réservé aux particuliers (`b2c`)
 * dont l'adresse n'est pas encore confirmée. Le parcours gratuit reste
 * ouvert : la confirmation n'est exigée qu'au moment de régler le forfait. Une
 * adresse mal saisie se corrige depuis le profil, où mène le lien du bandeau,
 * ou sur place (`onEditEmail`) avant la fin de l'onboarding, qui ferme le profil (#236).
 * Tons `warning` du design system (pêche, jamais le soleil du bouton secondaire).
 */
export function EmailVerificationBanner({
  pendingEmail = null,
  onEditEmail,
}: EmailVerificationBannerProps) {
  const { user } = useAuth()
  const { post, processing } = useForm({})

  if (!user || user.accountType !== ACCOUNT_TYPES.B2C || user.emailVerified) return null

  return (
    <section
      role="status"
      aria-labelledby="email-verification-title"
      className="flex flex-col gap-4 rounded-xl border border-warning/20 bg-warning-soft p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-warning"
          aria-hidden
        >
          <MailCheck size={18} />
        </span>
        <div className="min-w-0 wrap-anywhere">
          <p id="email-verification-title" className="text-title-sm text-ink">
            Confirmez votre adresse e-mail
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            Un lien de confirmation vous a été envoyé à{' '}
            <span className="font-medium text-ink">{user.email}</span>. Vous pouvez continuer vos
            exercices gratuits : la confirmation ne sera demandée que pour régler le forfait.
          </p>
          <p className="mt-2 text-sm text-ink-soft">
            {pendingEmail ? (
              <>
                Correction en attente pour{' '}
                <span className="font-medium text-ink">{pendingEmail}</span> : cliquez sur le lien
                reçu à cette adresse.
              </>
            ) : (
              'Adresse incorrecte ?'
            )}{' '}
            {onEditEmail ? (
              <button
                type="button"
                className={`cursor-pointer ${EDIT_CLASS}`}
                onClick={onEditEmail}
              >
                {EDIT_LABEL}
              </button>
            ) : (
              <AppLink href={EDIT_EMAIL_URL} className={EDIT_CLASS}>
                {EDIT_LABEL}
              </AppLink>
            )}
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0"
        isLoading={processing}
        onClick={() => post(RESEND_EMAIL_VERIFICATION_URL, { preserveScroll: true })}
      >
        Renvoyer le lien
      </Button>
    </section>
  )
}
