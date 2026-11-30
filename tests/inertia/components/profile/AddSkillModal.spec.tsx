import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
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
    expect(screen.getByRole('heading', { name: 'Ajouter une Compétence' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom de la compétence' })).toHaveValue('Excel')
    expect(screen.getByText('Niveau Confirmé')).toBeInTheDocument()
  })

  test('remonte le nom et le niveau choisis', async () => {
    const { user, onChange } = renderModal()
    fireEvent.change(screen.getByRole('textbox', { name: 'Nom de la compétence' }), {
      target: { value: 'Python' },
    })
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Python', level: 3 })
    await user.click(screen.getByRole('button', { name: '5' }))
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
    await user.click(screen.getAllByRole('button')[0])
    expect(onClose).toHaveBeenCalledOnce()
  })
})
