import { useForm } from '@inertiajs/react'
import React from 'react'
import { useRefusal } from '~/hooks/use_refusal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { Modal } from '../ui/Modal'
import { RefusalAlert } from '../ui/RefusalAlert'

interface Props {
  isOpen: boolean
  onClose: () => void
}

export const CreateOrganizationModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { data, setData, post, processing, errors, reset, transform } = useForm({
    name: '',
    slug: '',
    ownerName: '',
    ownerEmail: '',
  })
  const { refusal, whenAccepted } = useRefusal()

  transform((payload) => ({
    ...payload,
    slug: payload.slug.trim() || undefined,
  }))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    post('/dashboard/super-admin/organizations', {
      ...whenAccepted(() => {
        reset()
        onClose()
      }),
    })
  }

  const canSubmit = Boolean(data.name.trim() && data.ownerEmail.trim())

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Nouvelle organisation"
      description="Créez le cabinet et invitez le propriétaire (admin) par e-mail pour finaliser son accès."
      size="lg"
      dismissible={!processing}
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <fieldset className="space-y-4">
          <legend className="mb-3 text-sm font-semibold text-muted">Cabinet</legend>
          <Input
            label="Nom du cabinet"
            required
            data-autofocus
            placeholder="Cabinet Dupont"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            error={errors.name}
          />
          <Input
            label="Slug (optionnel)"
            placeholder="cabinet-dupont"
            value={data.slug}
            onChange={(e) => setData('slug', e.target.value)}
            error={errors.slug}
          />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-3 text-sm font-semibold text-muted">Propriétaire</legend>
          <Input
            label="Nom du propriétaire"
            required
            placeholder="Jean Dupont"
            value={data.ownerName}
            onChange={(e) => setData('ownerName', e.target.value)}
            error={errors.ownerName}
          />
          <Input
            label="Email du propriétaire"
            required
            type="email"
            placeholder="jean.dupont@cabinet.fr"
            value={data.ownerEmail}
            onChange={(e) => setData('ownerEmail', e.target.value)}
            error={errors.ownerEmail}
          />
        </fieldset>

        <RefusalAlert message={refusal} />

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            type="button"
            variant="secondary"
            className="sm:flex-1"
            onClick={onClose}
            disabled={processing}
          >
            Annuler
          </Button>
          <Button
            type="submit"
            className="sm:flex-1"
            disabled={!canSubmit || processing}
            isLoading={processing}
          >
            Créer et inviter
          </Button>
        </div>
      </form>
    </Modal>
  )
}
