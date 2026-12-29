import { router } from '@inertiajs/react'
import React, { useState } from 'react'
import Button from '~/components/ui/Button'

interface PendingEmailNoticeProps {
  /** Nouvelle adresse en attente de confirmation par lien (#143). */
  pendingEmail: string
  /** Route DELETE d'annulation de l'espace courant (conseiller ou candidat). */
  cancelUrl: string
}

/** Changement d'adresse en attente de confirmation, avec son annulation (#143). */
export function PendingEmailNotice({ pendingEmail, cancelUrl }: PendingEmailNoticeProps) {
  const [canceling, setCanceling] = useState(false)

  const cancel = () =>
    router.delete(cancelUrl, {
      preserveScroll: true,
      onStart: () => setCanceling(true),
      onFinish: () => setCanceling(false),
    })

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-info-soft px-4 py-3 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between">
      <p role="status" className="min-w-0 wrap-anywhere">
        Confirmation en attente pour <span className="font-medium text-ink">{pendingEmail}</span> :
        cliquez sur le lien reçu à cette adresse pour l’utiliser.
      </p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="shrink-0"
        onClick={cancel}
        isLoading={canceling}
        disabled={canceling}
      >
        Annuler la demande
      </Button>
    </div>
  )
}
