import { useState } from 'react'
import { screen, waitFor } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { LogoutModal } from '~/components/ui/LogoutModal'
import { expectFocusTrapped } from '../../support/focus'
import { renderWithUser } from '../../support/render'

/** Montée à la demande, comme dans `Layout`. */
function LogoutFlow({ onLogout }: { onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Quitter
      </button>
      {open && <LogoutModal onClose={() => setOpen(false)} onLogout={onLogout} />}
    </>
  )
}

describe('LogoutModal', () => {
  test('nommée et décrite, « Se déconnecter » confirme', async () => {
    const onLogout = vi.fn()
    const { user } = renderWithUser(<LogoutFlow onLogout={onLogout} />)
    await user.click(screen.getByRole('button', { name: 'Quitter' }))

    expect(screen.getByRole('dialog', { name: 'Déconnexion' })).toHaveAccessibleDescription(
      'Êtes-vous sûr de vouloir vous déconnecter ?'
    )
    await user.click(screen.getByRole('button', { name: 'Se déconnecter' }))
    expect(onLogout).toHaveBeenCalledOnce()
  })

  test('parcours clavier : focus sur « Annuler », piégé, Échap ferme et rend le focus (#243)', async () => {
    const onLogout = vi.fn()
    const { user } = renderWithUser(<LogoutFlow onLogout={onLogout} />)
    const trigger = screen.getByRole('button', { name: 'Quitter' })
    trigger.focus()
    await user.keyboard('{Enter}')

    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus())
    await expectFocusTrapped(user, screen.getByRole('dialog'))

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(onLogout).not.toHaveBeenCalled()
  })
})
