import { describe, expect, test, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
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

    const card = screen.getByText('Excel').closest('.group') as HTMLElement
    const [remove, ...levels] = within(card).getAllByRole('button')
    expect(levels).toHaveLength(5)
    await user.click(levels[1])
    expect(onLevelChange).toHaveBeenCalledWith('Excel', 2)
    await user.click(remove)
    expect(onRemove).toHaveBeenCalledWith('Excel')
  })
})
