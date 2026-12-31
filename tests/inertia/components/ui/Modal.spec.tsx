import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { useRef } from 'react'
import { Modal, type ModalProps } from '~/components/ui/Modal'
import { renderWithUser } from '../../support/render'

function renderModal(props: Partial<ModalProps> = {}) {
  const onClose = vi.fn()
  const utils = renderWithUser(
    <Modal open onClose={onClose} title="Titre de test" description="Une description" {...props}>
      <input aria-label="Premier champ" />
      <button type="button">Valider</button>
    </Modal>
  )
  return { ...utils, onClose }
}

describe('Modal', () => {
  test('rend un dialog modal nommé par son titre et décrit par sa description', async () => {
    renderModal()
    const dialog = await screen.findByRole('dialog', { name: 'Titre de test' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('Une description')
  })

  test('ne rend rien quand elle est fermée', () => {
    renderModal({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('le bouton fermer porte un libellé, personnalisable', async () => {
    const { user, onClose } = renderModal({ closeLabel: 'Fermer la fenêtre' })
    await user.click(await screen.findByRole('button', { name: 'Fermer la fenêtre' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('libellé « Fermer » par défaut', async () => {
    renderModal()
    expect(await screen.findByRole('button', { name: 'Fermer' })).toBeInTheDocument()
  })

  test('focus initial dans la boîte de dialogue', async () => {
    renderModal()
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))
  })

  test('focus initial sur l’élément demandé', async () => {
    function WithInitialFocus() {
      const ref = useRef<HTMLButtonElement>(null)
      return (
        <Modal open onClose={vi.fn()} title="Focus" initialFocus={ref}>
          <input aria-label="Champ" />
          <button ref={ref} type="button">
            Cible
          </button>
        </Modal>
      )
    }
    renderWithUser(<WithInitialFocus />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cible' })).toHaveFocus())
  })

  test('Échap ferme la boîte de dialogue', async () => {
    const { user, onClose } = renderModal()
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('non fermable pendant un envoi : Échap et bouton fermer sans effet', async () => {
    const { user, onClose } = renderModal({ dismissible: false })
    const close = await screen.findByRole('button', { name: 'Fermer' })
    expect(close).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })

  test('`compact` : sans croix, Échap ferme toujours', async () => {
    const { user, onClose } = renderModal({ compact: true })
    await screen.findByRole('dialog', { name: 'Titre de test' })
    expect(screen.queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })
})
