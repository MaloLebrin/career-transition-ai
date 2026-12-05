import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { AddSkillModal } from '~/components/profile/AddSkillModal'
import { renderWithUser } from '../../support/render'

function renderModal(skill = { name: 'Excel', level: 3 }) {
  const props = { onChange: vi.fn(), onSubmit: vi.fn(), onClose: vi.fn() }
  const utils = renderWithUser(<AddSkillModal skill={skill} {...props} />)
  return { ...utils, ...props }
}

describe('AddSkillModal', () => {
  test('affiche la compétence en cours et son niveau', () => {
    renderModal()
    expect(screen.getByRole('dialog', { name: 'Ajouter une compétence' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom de la compétence' })).toHaveValue('Excel')
    expect(screen.getByText('Niveau Confirmé')).toBeInTheDocument()
  })

  test('remonte le nom et le niveau choisis', async () => {
    const { user, onChange } = renderModal()
    fireEvent.change(screen.getByRole('textbox', { name: 'Nom de la compétence' }), {
      target: { value: 'Python' },
    })
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Python', level: 3 })
    expect(screen.getByRole('button', { name: '3 — Confirmé' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: '5 — Expert' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    await user.click(screen.getByRole('button', { name: '5 — Expert' }))
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Excel', level: 5 })
  })

  test('désactive l’ajout sans nom', () => {
    renderModal({ name: '  ', level: 3 })
    expect(screen.getByRole('button', { name: 'Ajouter au profil' })).toBeDisabled()
  })

  test('ajoute ou ferme', async () => {
    const { user, onSubmit, onClose } = renderModal()
    await user.click(screen.getByRole('button', { name: 'Ajouter au profil' }))
    expect(onSubmit).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('focus initial sur le nom, Échap ferme', async () => {
    const { user, onClose } = renderModal()
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Nom de la compétence' })).toHaveFocus()
    )
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('affiche l’erreur en ligne', () => {
    renderWithUser(
      <AddSkillModal
        skill={{ name: 'Excel', level: 3 }}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
        error="Cette compétence existe déjà."
      />
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Cette compétence existe déjà.')
  })
})
