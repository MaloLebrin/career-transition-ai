import { useState } from 'react'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { AddAdvisorModal } from '~/components/modals/AddAdvisorModal'
import { expectFocusTrapped } from '../../support/focus'
import {
  formSubmissions,
  resetInertiaMock,
  setInertiaOutcome,
  setPageProps,
} from '../../support/inertia_mock'
import { renderWithUser } from '../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

describe('AddAdvisorModal', () => {
  beforeEach(() => resetInertiaMock())

  async function invite(onClose: () => void) {
    const { user } = renderWithUser(<AddAdvisorModal onClose={onClose} />)
    await user.type(screen.getByRole('textbox', { name: /Nom complet/ }), 'Sophie Martin')
    await user.type(
      screen.getByRole('textbox', { name: /Email professionnel/ }),
      'sophie@example.test'
    )
    await user.click(screen.getByRole('button', { name: "Envoyer l'invitation" }))
  }

  test('invitation envoyée : la fenêtre se ferme', async () => {
    setInertiaOutcome('success')
    const onClose = vi.fn()
    await invite(onClose)

    expect(formSubmissions[0]).toMatchObject({
      method: 'post',
      url: '/dashboard/conseiller/settings/organization/advisors',
      data: { name: 'Sophie Martin', email: 'sophie@example.test' },
    })
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('licence atteinte : la fenêtre reste ouverte avec la saisie et le motif', async () => {
    setInertiaOutcome('success')
    setPageProps({ flash: { error: 'Limite de licences atteinte.' } })
    const onClose = vi.fn()
    await invite(onClose)

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Limite de licences atteinte.')
    expect(screen.getByRole('textbox', { name: /Nom complet/ })).toHaveValue('Sophie Martin')
    expect(screen.getByRole('textbox', { name: /Email professionnel/ })).toHaveValue(
      'sophie@example.test'
    )
  })

  test('fenêtre, fermeture et choix du rôle ont un nom accessible (#245)', async () => {
    const onClose = vi.fn()
    const { user } = renderWithUser(<AddAdvisorModal onClose={onClose} />)

    expect(screen.getByRole('dialog', { name: 'Nouveau Collaborateur' })).toBeInTheDocument()
    const roles = within(screen.getByRole('group', { name: 'Rôle et permissions' }))
    const admin = roles.getByRole('button', { name: /Admin/ })
    expect(admin).toHaveAttribute('aria-pressed', 'false')
    await user.click(admin)
    expect(admin).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('parcours clavier : focus sur le nom, piégé, Échap rend le focus (#243)', async () => {
    function InviteFlow() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Inviter
          </button>
          {open && <AddAdvisorModal onClose={() => setOpen(false)} />}
        </>
      )
    }
    const { user } = renderWithUser(<InviteFlow />)
    const trigger = screen.getByRole('button', { name: 'Inviter' })
    trigger.focus()
    await user.keyboard('{Enter}')

    await waitFor(() => expect(screen.getByRole('textbox', { name: /Nom complet/ })).toHaveFocus())
    await expectFocusTrapped(user, screen.getByRole('dialog'))

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  test('envoi en cours : Échap et « Fermer » sans effet (#243)', async () => {
    const onClose = vi.fn()
    await invite(onClose)

    expect(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled()
    await userEvent.setup().keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })
})
