import { describe, expect, test, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { ProfileSkillsTab } from '~/components/profile/ProfileSkillsTab'
import { renderWithUser } from '../../support/render'

function renderTab(skills = [{ name: 'Excel', level: 4 }]) {
  const props = { onAddClick: vi.fn(), onLevelChange: vi.fn(), onRemove: vi.fn() }
  const utils = renderWithUser(<ProfileSkillsTab skills={skills} {...props} />)
  return { ...utils, ...props }
}

describe('ProfileSkillsTab', () => {
  test('affiche chaque compétence avec son niveau', () => {
    renderTab([
      { name: 'Excel', level: 4 },
      { name: 'SQL', level: 1 },
    ])
    expect(screen.getByText('Excel')).toBeInTheDocument()
    expect(screen.getByText('Avancé')).toBeInTheDocument()
    expect(screen.getByText('Débutant')).toBeInTheDocument()
  })

  test('affiche l’état vide', () => {
    renderTab([])
    expect(screen.getByText('Identifiez vos forces professionnelles')).toBeInTheDocument()
  })

  test('ouvre l’ajout, change le niveau et supprime', async () => {
    const { user, onAddClick, onLevelChange, onRemove } = renderTab()
    await user.click(screen.getByRole('button', { name: '+ Ajouter une compétence' }))
    expect(onAddClick).toHaveBeenCalledOnce()

    expect(screen.getAllByRole('button', { name: /^Excel : niveau/ })).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Excel : niveau 4 — Avancé' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(
      screen.getByRole('button', { name: 'Excel : niveau 2 — Intermédiaire' })
    ).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: 'Excel : niveau 2 — Intermédiaire' }))
    expect(onLevelChange).toHaveBeenCalledWith('Excel', 2)
    // Toujours visible : un écran tactile n'a pas de survol.
    const remove = screen.getByRole('button', { name: 'Retirer Excel' })
    expect(remove).toHaveClass('h-10')
    expect(remove.closest('[class*="opacity-0"]')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Retirer Excel' }))
    expect(onRemove).toHaveBeenCalledWith('Excel')
  })
})
