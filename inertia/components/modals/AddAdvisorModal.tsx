import type { OrganizationTeamRole } from '#shared/constants/organisation'
import { useForm } from '@inertiajs/react'
import React, { useCallback } from 'react'
import { useRefusal } from '~/hooks/use_refusal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { Modal } from '../ui/Modal'
import { RefusalAlert } from '../ui/RefusalAlert'

interface Props {
  onClose: () => void
}

const roles: { id: OrganizationTeamRole; title: string; desc: string }[] = [
  { id: 'admin', title: 'Administrateur', desc: 'Gestion du cabinet, équipe et licences' },
  { id: 'advisor', title: 'Conseiller', desc: 'Accompagnement des candidats du cabinet' },
]

export const AddAdvisorModal: React.FC<Props> = ({ onClose }) => {
  const { data, setData, post, processing, errors, reset } = useForm({
    name: '',
    email: '',
    role: 'advisor' as OrganizationTeamRole,
  })
  const { refusal, whenAccepted } = useRefusal()

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      post('/dashboard/conseiller/settings/organization/advisors', {
        ...whenAccepted(() => {
          reset()
          onClose()
        }),
      })
    },
    [post, reset, onClose, whenAccepted]
  )

  return (
    <Modal
      open
      onClose={onClose}
      title="Nouveau Collaborateur"
      description="Définissez l'identité et le niveau d'accès du conseiller."
      size="lg"
      dismissible={!processing}
    >
      <form onSubmit={handleSubmit} className="space-y-8">
        <div className="space-y-6">
          <Input
            label="Nom complet"
            required
            data-autofocus
            placeholder="Sophie Martin"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            error={errors.name}
          />
          <Input
            label="Email professionnel"
            required
            type="email"
            placeholder="s.martin@votre-cabinet.fr"
            value={data.email}
            onChange={(e) => setData('email', e.target.value)}
            error={errors.email}
          />
        </div>

        <div className="space-y-4">
          <p id="add-advisor-role-label" className="text-sm font-semibold text-muted">
            Rôle et permissions
          </p>
          <div
            role="group"
            aria-labelledby="add-advisor-role-label"
            className="grid grid-cols-1 gap-3"
          >
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={data.role === r.id}
                onClick={() => setData('role', r.id)}
                className={`p-4 rounded-2xl border-2 text-left transition-all flex items-center justify-between group cursor-pointer disabled:cursor-not-allowed ${
                  data.role === r.id
                    ? 'border-accent bg-accent-soft'
                    : 'border-hairline bg-surface hover:border-hairline-strong'
                }`}
              >
                <div>
                  <div
                    className={`font-bold text-sm ${
                      data.role === r.id ? 'text-accent' : 'text-ink'
                    }`}
                  >
                    {r.title}
                  </div>
                  <div className="text-xs text-muted">{r.desc}</div>
                </div>
                {data.role === r.id && (
                  <div className="w-5 h-5 shrink-0 bg-accent rounded-full flex items-center justify-center text-white">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="3"
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  </div>
                )}
              </button>
            ))}
          </div>
          {errors.role && <p className="text-xs font-semibold text-danger">{errors.role}</p>}
        </div>

        <RefusalAlert message={refusal} />

        <div className="pt-4 flex flex-col gap-3">
          <Button
            type="submit"
            className="w-full"
            variant="secondary"
            size="lg"
            isLoading={processing}
            disabled={processing}
          >
            Envoyer l'invitation
          </Button>
          <p className="text-xs text-muted text-center">
            L'utilisateur recevra ses accès immédiatement par email.
          </p>
        </div>
      </form>
    </Modal>
  )
}
