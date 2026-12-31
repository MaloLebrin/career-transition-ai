import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { test, expect, vi } from 'vitest'
import ConfirmModal, { type ConfirmModalState } from '~/components/ui/ConfirmModal'
import { expectFocusTrapped } from '../../support/focus'
import { renderWithUser } from '../../support/render'

test('ConfirmModal does not render when closed', () => {
  render(<ConfirmModal isOpen={false} title="Delete" onCancel={vi.fn()} onConfirm={vi.fn()} />)
  expect(screen.queryByText('Delete')).not.toBeInTheDocument()
})

test('ConfirmModal renders title, description and actions', () => {
  render(
    <ConfirmModal
      isOpen
      title="Supprimer"
      description="Cette action est définitive."
      cancelLabel="Annuler"
      confirmLabel="Supprimer"
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />
  )

  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Supprimer' })).toBeInTheDocument()
  expect(screen.getByText('Cette action est définitive.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Annuler' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument()
})

test('ConfirmModal disables cancel while loading', () => {
  render(
    <ConfirmModal
      isOpen
      title="Supprimer"
      state="loading"
      cancelLabel="Annuler"
      confirmLabel="Supprimer"
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />
  )

  expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
})

test('ConfirmModal shows error message in error state', () => {
  render(
    <ConfirmModal
      isOpen
      title="Supprimer"
      state="error"
      errorMessage="Impossible."
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />
  )

  expect(screen.getByRole('alert')).toHaveTextContent('Impossible.')
})

test('ConfirmModal maps every variant onto a real button variant (no `undefined` class)', () => {
  const { rerender } = render(
    <ConfirmModal
      isOpen
      title="?"
      variant="warning"
      confirmLabel="Oui"
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />
  )
  expect(screen.getByRole('button', { name: 'Oui' })).toHaveClass('bg-surface', 'text-ink')
  expect(screen.getByRole('button', { name: 'Oui' }).className).not.toContain('undefined')

  rerender(
    <ConfirmModal
      isOpen
      title="?"
      variant="success"
      confirmLabel="Oui"
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />
  )
  expect(screen.getByRole('button', { name: 'Oui' })).toHaveClass('bg-primary')
  expect(screen.getByRole('button', { name: 'Oui' }).className).not.toContain('undefined')

  rerender(
    <ConfirmModal
      isOpen
      title="?"
      variant="danger"
      confirmLabel="Oui"
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />
  )
  expect(screen.getByRole('button', { name: 'Oui' })).toHaveClass('bg-danger')
})

/** Déclencheur + fenêtre, comme dans les écrans qui l'utilisent. */
function DeleteFlow({ state, onCancel }: { state?: ConfirmModalState; onCancel?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Supprimer la note
      </button>
      <ConfirmModal
        isOpen={open}
        title="Supprimer cette note ?"
        description="Cette action est définitive."
        state={state}
        confirmLabel="Supprimer"
        onCancel={() => {
          onCancel?.()
          setOpen(false)
        }}
        onConfirm={vi.fn()}
      />
    </>
  )
}

test('parcours clavier : focus sur « Annuler », piégé, Échap ferme et rend le focus (#243)', async () => {
  const { user } = renderWithUser(<DeleteFlow />)
  const trigger = screen.getByRole('button', { name: 'Supprimer la note' })
  trigger.focus()
  await user.keyboard('{Enter}')

  const dialog = screen.getByRole('dialog', { name: 'Supprimer cette note ?' })
  expect(dialog).toHaveAccessibleDescription('Cette action est définitive.')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus())
  await expectFocusTrapped(user, dialog)

  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await waitFor(() => expect(trigger).toHaveFocus())
})

test('action en cours : ni Échap ni le clic sur le fond ne ferment (#243)', async () => {
  const onCancel = vi.fn()
  const { user } = renderWithUser(<DeleteFlow state="loading" onCancel={onCancel} />)
  await user.click(screen.getByRole('button', { name: 'Supprimer la note' }))

  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('dialog').querySelector('.fixed')!)
  expect(onCancel).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})
