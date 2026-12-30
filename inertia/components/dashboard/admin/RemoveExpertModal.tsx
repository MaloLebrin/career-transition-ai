import { router } from '@inertiajs/react'
import { useState } from 'react'
import { BILLING_ADMIN_PATHS } from '#shared/constants/billing'
import type { B2cCandidateRow } from '#shared/types/billing/admin'
import Button from '~/components/ui/Button'
import { Modal } from '~/components/ui/Modal'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import { useRefusal } from '~/hooks/use_refusal'

interface RemoveExpertModalProps {
  /** Particulier dont on retire l'expert ; `null` = modale fermée. */
  candidate: Pick<B2cCandidateRow, 'id' | 'name' | 'expert'> | null
  onClose: () => void
}

/** Confirmation du retrait de l'expert d'un particulier (#236). */
export function RemoveExpertModal({ candidate, onClose }: RemoveExpertModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const { refusal, clearRefusal, whenAccepted } = useRefusal()
  const expert = candidate?.expert ?? null

  const close = () => {
    clearRefusal()
    onClose()
  }

  const confirmRemoval = () => {
    if (!candidate || !expert || submitting) return
    setSubmitting(true)
    router.delete(BILLING_ADMIN_PATHS.expert(candidate.id), {
      data: { currentExpertUserId: expert.id },
      preserveScroll: true,
      ...whenAccepted(close),
      onFinish: () => setSubmitting(false),
    })
  }

  return (
    <Modal
      open={candidate !== null && expert !== null}
      onClose={close}
      title="Retirer l’expert ?"
      description={
        expert &&
        `${expert.name} n’aura plus accès à la fiche ni aux messages de ${candidate?.name}. La conversation revient à la file commune et le particulier pourra demander un nouvel expert. Rien n’est supprimé.`
      }
      dismissible={!submitting}
    >
      <div className="space-y-6">
        <RefusalAlert message={refusal} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            type="button"
            variant="secondary"
            className="sm:flex-1"
            data-autofocus
            onClick={close}
            disabled={submitting}
          >
            Annuler
          </Button>
          <Button
            type="button"
            variant="danger"
            className="sm:flex-1"
            onClick={confirmRemoval}
            disabled={submitting}
            isLoading={submitting}
          >
            Retirer l’expert
          </Button>
        </div>
      </div>
    </Modal>
  )
}
