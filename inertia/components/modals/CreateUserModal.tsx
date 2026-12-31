import { useForm } from '@inertiajs/react'
import React, { useCallback } from 'react'
import { SUPER_ADMIN_CREATABLE_ROLES } from '#shared/constants/roles'
import { ROLE_LABELS } from '#shared/helpers/roles'
import type { UserRole } from '#shared/types/advisor/roles'
import { useRefusal } from '~/hooks/use_refusal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { Modal } from '../ui/Modal'
import { RefusalAlert } from '../ui/RefusalAlert'

interface OrganizationOption {
  id: number
  name: string
  slug: string
}

interface Props {
  isOpen: boolean
  onClose: () => void
  organizations: OrganizationOption[]
}

export const CreateUserModal: React.FC<Props> = ({ isOpen, onClose, organizations }) => {
  const { data, setData, post, processing, errors, reset, transform } = useForm({
    organizationId: '' as string | number,
    name: '',
    email: '',
    role: 'advisor' as UserRole,
  })

  const { refusal, whenAccepted } = useRefusal()

  transform((payload) => ({
    ...payload,
    organizationId:
      typeof payload.organizationId === 'string'
        ? Number(payload.organizationId)
        : payload.organizationId,
  }))

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      post('/dashboard/super-admin/users', {
        ...whenAccepted(() => {
          reset()
          onClose()
        }),
      })
    },
    [post, reset, onClose, whenAccepted]
  )

  const canSubmit = Boolean(
    String(data.organizationId).trim() &&
    data.name.trim() &&
    data.email.trim() &&
    organizations.length > 0
  )

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Nouvel utilisateur"
      description="Créez un compte dans un cabinet client et envoyez-lui un lien pour définir son mot de passe."
      size="lg"
      dismissible={!processing}
    >
      {organizations.length === 0 ? (
        <p className="text-sm text-muted text-center py-4">
          Aucune organisation cliente disponible. Créez d’abord une organisation.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="create-user-organization"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Organisation
            </label>
            <select
              id="create-user-organization"
              data-autofocus
              value={data.organizationId === '' ? '' : String(data.organizationId)}
              onChange={(e) => setData('organizationId', e.target.value)}
              className="w-full border border-hairline-strong rounded-xl text-sm px-4 py-3 text-ink bg-surface outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
              required
            >
              <option value="">Choisir un cabinet…</option>
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            {errors.organizationId && (
              <p className="mt-1 text-xs font-semibold text-danger">{errors.organizationId}</p>
            )}
          </div>

          <Input
            label="Nom complet"
            required
            placeholder="Jean Dupont"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            error={errors.name}
          />
          <Input
            label="Email"
            required
            type="email"
            placeholder="jean@cabinet.fr"
            value={data.email}
            onChange={(e) => setData('email', e.target.value)}
            error={errors.email}
          />

          <div>
            <label htmlFor="create-user-role" className="mb-1.5 block text-sm font-medium text-ink">
              Rôle
            </label>
            <select
              id="create-user-role"
              value={data.role}
              onChange={(e) => setData('role', e.target.value as UserRole)}
              className="w-full border border-hairline-strong rounded-xl text-sm px-4 py-3 text-ink bg-surface outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
            >
              {SUPER_ADMIN_CREATABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            {errors.role && <p className="mt-1 text-xs font-semibold text-danger">{errors.role}</p>}
          </div>

          <RefusalAlert message={refusal} />

          <div className="flex flex-col sm:flex-row gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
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
      )}
    </Modal>
  )
}
