import { router } from '@inertiajs/react'
import { useState } from 'react'
import { SUPER_ADMIN_PATHS } from '#shared/constants/super_admin'
import type { OrganizationListItem } from '#shared/types/super_admin/lists'
import Button from '~/components/ui/Button'
import { Modal } from '~/components/ui/Modal'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import { useRefusal } from '~/hooks/use_refusal'

interface DeleteOrganizationModalProps {
  /** Organisation à supprimer ; `null` = modale fermée. */
  organization: Pick<OrganizationListItem, 'id' | 'name'> | null
  onClose: () => void
}

/**
 * Confirmation de suppression d'une organisation cliente (#229). Un refus du serveur
 * (organisation non vide) garde la modale ouverte avec son motif.
 */
export function DeleteOrganizationModal({ organization, onClose }: DeleteOrganizationModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const { refusal, clearRefusal, whenAccepted } = useRefusal()

  const close = () => {
    clearRefusal()
    onClose()
  }

  const confirmDelete = () => {
    if (!organization || submitting) return
    setSubmitting(true)
    router.delete(SUPER_ADMIN_PATHS.organization(organization.id), {
      preserveScroll: true,
      ...whenAccepted(close),
      onFinish: () => setSubmitting(false),
    })
  }

  return (
    <Modal
      open={organization !== null}
      onClose={close}
      title="Supprimer cette organisation ?"
      description={
        organization &&
        `« ${organization.name} » sera supprimée définitivement. Seule une organisation sans compte ni candidat peut l’être.`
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
            onClick={confirmDelete}
            disabled={submitting}
            isLoading={submitting}
          >
            Supprimer
          </Button>
        </div>
      </div>
    </Modal>
  )
}
