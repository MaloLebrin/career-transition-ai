import React from 'react'
import Button, { type ButtonVariant } from '~/components/ui/Button'
import { Modal } from '~/components/ui/Modal'

export type ConfirmModalVariant = 'danger' | 'warning' | 'info' | 'success'
export type ConfirmModalState = 'idle' | 'loading' | 'success' | 'error'

type Props = {
  isOpen: boolean
  title: string
  description?: string

  /** Visual intent for the confirm action. */
  variant?: ConfirmModalVariant

  /** Controlled state to reflect async operations. */
  state?: ConfirmModalState

  confirmLabel?: string
  cancelLabel?: string

  /** Optional status copy when state=success/error */
  successMessage?: string
  errorMessage?: string

  onCancel: () => void
  onConfirm: () => void
}

function variantToButton(variant: ConfirmModalVariant): ButtonVariant {
  switch (variant) {
    case 'danger':
      return 'danger'
    case 'warning':
      return 'secondary'
    case 'success':
      return 'primary'
    case 'info':
    default:
      return 'primary'
  }
}

/** Confirmation d'une action : tant qu'elle est en cours (`loading`), rien ne ferme la fenêtre. */
export default function ConfirmModal({
  isOpen,
  title,
  description,
  variant = 'danger',
  state = 'idle',
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  successMessage,
  errorMessage,
  onCancel,
  onConfirm,
}: Props) {
  const isLoading = state === 'loading'
  const isSuccess = state === 'success'
  const isError = state === 'error'

  return (
    <Modal
      open={isOpen}
      onClose={onCancel}
      title={title}
      description={description}
      size="sm"
      compact
      dismissible={!isLoading}
    >
      {(isError || isSuccess) && (
        <div
          className={`mb-6 rounded-2xl p-4 text-sm font-bold ${
            isError
              ? 'bg-danger-soft text-danger border border-danger/20'
              : 'bg-success-soft text-success border border-success/20'
          }`}
          role={isError ? 'alert' : undefined}
        >
          {isError ? (errorMessage ?? 'Une erreur est survenue.') : (successMessage ?? 'Terminé.')}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 sm:justify-end">
        <Button
          variant="outline"
          size="md"
          wrapOnMobile
          data-autofocus
          onClick={onCancel}
          disabled={isLoading}
        >
          {cancelLabel}
        </Button>
        <Button
          variant={variantToButton(variant)}
          size="md"
          wrapOnMobile
          onClick={onConfirm}
          isLoading={isLoading}
          disabled={isSuccess}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
