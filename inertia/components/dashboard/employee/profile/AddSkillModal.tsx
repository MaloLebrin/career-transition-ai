import SkillForm from '~/components/dashboard/employee/profile/SkillForm'
import { Modal } from '~/components/ui/Modal'

interface AvailableSkill {
  id: number
  name: string
  category: string | null
}

type Props = {
  onClose: () => void
  availableSkills?: AvailableSkill[]
}

export default function AddSkillModal({ onClose, availableSkills = [] }: Props) {
  return (
    <Modal
      open
      onClose={onClose}
      title="Ajouter une compétence"
      description="Sélectionne ou crée une compétence et indique ton niveau (1 à 5)."
    >
      <SkillForm onCancel={onClose} availableSkills={availableSkills} />
    </Modal>
  )
}
