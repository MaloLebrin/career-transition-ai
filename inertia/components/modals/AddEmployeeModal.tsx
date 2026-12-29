import React from 'react'
import { useForm } from '@inertiajs/react'
import { useRefusal } from '~/hooks/use_refusal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { Modal } from '../ui/Modal'
import { RefusalAlert } from '../ui/RefusalAlert'

interface Props {
  onClose: () => void
}

export const AddEmployeeModal: React.FC<Props> = ({ onClose }) => {
  const { data, setData, post, processing, errors, reset } = useForm({
    name: '',
    email: '',
    currentRole: '',
    targetRole: '',
    summary: '',
  })
  const { refusal, whenAccepted } = useRefusal()

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    post('/dashboard/conseiller/employees', {
      ...whenAccepted(() => {
        reset()
        onClose()
      }),
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Inviter un talent"
      description="L'invitation sera envoyée par e-mail pour qu'il complète son profil."
      dismissible={!processing}
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-4">
          <Input
            label="Nom complet"
            required
            data-autofocus
            placeholder="Ex: Jean Dupont"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            error={errors.name}
          />
          <Input
            label="Email professionnel"
            required
            type="email"
            placeholder="j.dupont@exemple.fr"
            value={data.email}
            onChange={(e) => setData('email', e.target.value)}
            error={errors.email}
          />
        </div>

        <RefusalAlert message={refusal} />

        <Button type="submit" className="w-full" size="lg" disabled={processing}>
          {processing ? 'Envoi...' : "Envoyer l'invitation"}
        </Button>
      </form>
    </Modal>
  )
}
