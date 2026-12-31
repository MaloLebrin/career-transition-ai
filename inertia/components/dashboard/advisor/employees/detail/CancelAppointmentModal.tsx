import { hasAppointmentStarted } from '#shared/helpers/appointment'
import { formatDateTimeFR } from '#shared/helpers/date'
import ConfirmModal from '~/components/ui/ConfirmModal'
import type { SupportPlanStep } from '~/types'

interface CancelAppointmentModalProps {
  /** Rendez-vous à annuler, `null` : rien à confirmer. */
  step: SupportPlanStep | null
  isLoading: boolean
  /** Motif d'un refus du serveur. */
  refusal: string | null
  onConfirm: () => void
  onClose: () => void
}

/** Confirmation d'une annulation de rendez-vous (#237) : dit qui sera prévenu et ce qui reste. */
export function CancelAppointmentModal({
  step,
  isLoading,
  refusal,
  onConfirm,
  onClose,
}: CancelAppointmentModalProps) {
  if (!step) return null
  const notice = hasAppointmentStarted(step.scheduledAt) ? '' : ' Le candidat en sera prévenu.'

  return (
    <ConfirmModal
      isOpen
      title={`Annuler le RDV ${(step.sortOrder ?? 0) + 1} ?`}
      description={`Le rendez-vous du ${formatDateTimeFR(step.scheduledAt)} sera marqué comme annulé.${notice} L’étape et ses exercices ne changent pas.`}
      state={isLoading ? 'loading' : refusal ? 'error' : 'idle'}
      errorMessage={refusal ?? undefined}
      confirmLabel="Annuler le rendez-vous"
      cancelLabel="Garder le rendez-vous"
      onConfirm={onConfirm}
      onCancel={onClose}
      variant="danger"
    />
  )
}
