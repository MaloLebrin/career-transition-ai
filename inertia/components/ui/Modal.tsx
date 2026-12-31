import { Description, Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { X } from 'lucide-react'
import React, { type RefObject } from 'react'

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl'

const SIZES: Record<ModalSize, string> = {
  'sm': 'max-w-md',
  'md': 'max-w-lg',
  'lg': 'max-w-xl',
  'xl': 'max-w-2xl',
  '2xl': 'max-w-6xl',
}

export interface ModalProps {
  open: boolean
  onClose: () => void
  /** Titre obligatoire : il nomme la boîte de dialogue (`aria-labelledby`). */
  title: React.ReactNode
  /** Texte d'introduction, relié par `aria-describedby`. */
  description?: React.ReactNode
  children: React.ReactNode
  size?: ModalSize
  /** Libellé accessible du bouton de fermeture (icône seule). */
  closeLabel?: string
  /**
   * `false` pendant un envoi : Échap, clic sur le fond et bouton fermer sont sans effet.
   * Défaut `true`.
   */
  dismissible?: boolean
  /**
   * Élément qui reçoit le focus à l'ouverture. Sans lui, Headless UI prend le premier
   * élément marqué `data-autofocus`, sinon le premier élément focalisable du panneau.
   */
  initialFocus?: RefObject<HTMLElement | null>
  /**
   * Simple confirmation : titre plus petit et pas de croix. Le contenu doit alors porter
   * un bouton qui ferme (« Annuler »).
   */
  compact?: boolean
  className?: string
}

/**
 * Boîte de dialogue modale (DESIGN.md) sur le `Dialog` de Headless UI : rôle `dialog`,
 * `aria-modal`, piège du focus, retour du focus à la fermeture, Échap et clic sur le fond.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
  closeLabel = 'Fermer',
  dismissible = true,
  initialFocus,
  compact = false,
  className = '',
}: ModalProps) {
  const handleClose = () => {
    if (dismissible) onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      initialFocus={initialFocus}
      className="relative z-200"
    >
      <DialogBackdrop className="fixed inset-0 bg-ink/60" />
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <DialogPanel
            className={`relative w-full ${SIZES[size]} rounded-2xl border border-hairline bg-surface p-6 shadow-raised sm:p-8 ${className}`}
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <DialogTitle
                  className={
                    compact ? 'text-xl font-bold text-ink' : 'text-2xl font-extrabold text-ink'
                  }
                >
                  {title}
                </DialogTitle>
                {description && (
                  <Description className={`mt-2 text-muted ${compact ? 'text-sm' : ''}`}>
                    {description}
                  </Description>
                )}
              </div>
              {!compact && (
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={!dismissible}
                  aria-label={closeLabel}
                  className="shrink-0 cursor-pointer rounded-full p-2 text-muted transition-colors hover:bg-surface-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
            {children}
          </DialogPanel>
        </div>
      </div>
    </Dialog>
  )
}
