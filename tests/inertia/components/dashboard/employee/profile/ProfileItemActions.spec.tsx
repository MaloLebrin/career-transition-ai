import { screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { ProfileItemActions } from '~/components/dashboard/employee/profile/ProfileItemActions'
import { renderWithUser } from '../../../../support/render'

function renderActions() {
  const handlers = { onEdit: vi.fn(), onDelete: vi.fn() }
  const utils = renderWithUser(
    <ProfileItemActions itemLabel="la formation BTS Comptabilité" {...handlers} />
  )
  return {
    ...utils,
    ...handlers,
    edit: screen.getByRole('button', { name: 'Modifier la formation BTS Comptabilité' }),
    remove: screen.getByRole('button', { name: 'Supprimer la formation BTS Comptabilité' }),
  }
}

describe('ProfileItemActions', () => {
  // Non-régression : masquées au repos, elles étaient invisibles sur écran tactile.
  test('les actions sont visibles sans survol, avec une cible de 40 px', () => {
    const { edit, remove } = renderActions()
    for (const button of [edit, remove]) {
      expect(button).toHaveClass('h-10', 'w-10')
      expect(button.closest('[class*="opacity-0"]')).toBeNull()
    }
  })

  test('au clavier : Tab atteint chaque action, Entrée l’active', async () => {
    const { user, edit, remove, onEdit, onDelete } = renderActions()
    await user.tab()
    expect(edit).toHaveFocus()
    await user.keyboard('{Enter}')
    await user.tab()
    expect(remove).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onEdit).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()
  })
})
