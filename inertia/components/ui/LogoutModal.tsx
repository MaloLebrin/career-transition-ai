import Button from '~/components/ui/Button'
import { Modal } from '~/components/ui/Modal'

interface LogoutModalProps {
  onClose: () => void
  onLogout: () => void
}

/** Montée seulement quand la déconnexion est demandée : toujours ouverte. */
export const LogoutModal = ({ onClose, onLogout }: LogoutModalProps) => (
  <Modal
    open
    onClose={onClose}
    title="Déconnexion"
    description="Êtes-vous sûr de vouloir vous déconnecter ?"
    size="sm"
    compact
  >
    <div className="flex flex-col sm:flex-row gap-3 sm:justify-end">
      <Button variant="outline" size="md" data-autofocus onClick={onClose}>
        Annuler
      </Button>
      <Button variant="danger" size="md" onClick={onLogout}>
        Se déconnecter
      </Button>
    </div>
  </Modal>
)
