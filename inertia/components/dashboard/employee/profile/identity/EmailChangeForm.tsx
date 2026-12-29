import { useForm } from '@inertiajs/react'
import React from 'react'
import { rateLimitError } from '#shared/helpers/rate_limit'
import { PendingEmailNotice } from '~/components/profile/PendingEmailNotice'
import Button from '~/components/ui/Button'
import Input from '~/components/ui/Input'

export const CANDIDATE_EMAIL_CHANGE_URL = '/dashboard/candidat/profile/email-change'
/** `id` de la carte sur le profil : cible du bandeau de vérification d'e-mail. */
export const CANDIDATE_EMAIL_CHANGE_ANCHOR = 'adresse-e-mail'

interface EmailChangeFormProps {
  /** Adresse de connexion actuelle du compte. */
  currentEmail: string
  /** Nouvelle adresse en attente de confirmation par lien. */
  pendingEmail?: string | null
}

/**
 * Changement d'adresse e-mail du candidat : la nouvelle adresse ne remplace
 * l'actuelle qu'après un clic sur le lien qui lui est envoyé (#143).
 */
export function EmailChangeForm({ currentEmail, pendingEmail = null }: EmailChangeFormProps) {
  const form = useForm({ email: '' })
  const throttled = rateLimitError(form.errors)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    form.post(CANDIDATE_EMAIL_CHANGE_URL, {
      preserveScroll: true,
      onSuccess: () => form.reset(),
    })
  }

  return (
    <div className="space-y-6">
      <p className="break-words text-sm text-ink-soft">
        Adresse actuelle : <span className="font-medium text-ink">{currentEmail}</span>
      </p>

      {pendingEmail && (
        <PendingEmailNotice pendingEmail={pendingEmail} cancelUrl={CANDIDATE_EMAIL_CHANGE_URL} />
      )}

      <form onSubmit={handleSubmit} className="space-y-6" aria-label="Changer mon adresse e-mail">
        {throttled && (
          <p role="alert" className="text-sm font-medium text-danger">
            {throttled}
          </p>
        )}
        <Input
          label="Nouvelle adresse e-mail"
          type="email"
          autoComplete="email"
          required
          maxLength={255}
          value={form.data.email}
          onChange={(e) => form.setData('email', e.target.value)}
          error={form.errors.email}
          hint="Elle ne remplace l’actuelle qu’après un clic sur le lien de confirmation que nous lui envoyons."
        />
        <Button
          type="submit"
          variant="secondary"
          className="w-full"
          isLoading={form.processing}
          disabled={form.processing || !form.data.email.trim()}
        >
          Envoyer le lien de confirmation
        </Button>
      </form>
    </div>
  )
}
