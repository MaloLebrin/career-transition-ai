import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { ROLE_LABELS } from '#shared/helpers/roles'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { CreateUserModal } from '../../../../inertia/components/modals/CreateUserModal'
import {
  formSubmissions,
  resetInertiaMock,
  setInertiaOutcome,
  setPageProps,
} from '../../support/inertia_mock'
import { expectFocusTrapped } from '../../support/focus'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

const organizations = [{ id: 1, name: 'Cabinet A', slug: 'cabinet-a' }]

describe('CreateUserModal', () => {
  beforeEach(() => resetInertiaMock())

  test('returns null when closed', () => {
    const { container } = render(
      <CreateUserModal isOpen={false} onClose={vi.fn()} organizations={organizations} />
    )
    expect(container.firstChild).toBeNull()
  })

  /** Régression #96 : un candidat se crée par un conseiller ou par inscription, jamais ici. */
  test('propose conseiller, admin et expert, jamais candidat ni super admin', () => {
    render(<CreateUserModal isOpen onClose={vi.fn()} organizations={organizations} />)

    const options = screen
      .getAllByRole('option')
      .map((option) => option.textContent)
      .filter((label) => label !== 'Choisir un cabinet…' && label !== 'Cabinet A')

    expect(options).toEqual([
      ROLE_LABELS[USERS_ROLES.ADVISOR],
      ROLE_LABELS[USERS_ROLES.ADMIN],
      ROLE_LABELS[USERS_ROLES.EXPERT],
    ])
    expect(options).not.toContain(ROLE_LABELS[USERS_ROLES.EMPLOYEE])
  })

  test('listes et fermeture ont un nom accessible (#245)', async () => {
    const onClose = vi.fn()
    render(<CreateUserModal isOpen onClose={onClose} organizations={organizations} />)

    expect(screen.getByRole('combobox', { name: 'Organisation' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Rôle' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('sans organisation cliente : invite à en créer une', () => {
    render(<CreateUserModal isOpen onClose={vi.fn()} organizations={[]} />)
    expect(screen.getByText(/Aucune organisation cliente disponible/)).toBeInTheDocument()
  })

  async function createUser(onClose: () => void) {
    const user = userEvent.setup()
    render(<CreateUserModal isOpen onClose={onClose} organizations={organizations} />)
    await user.selectOptions(screen.getAllByRole('combobox')[0], 'Cabinet A')
    await user.type(screen.getByRole('textbox', { name: /Nom complet/ }), 'Sophie Martin')
    await user.type(screen.getByRole('textbox', { name: /Email/ }), 'sophie@example.test')
    await user.click(screen.getByRole('button', { name: 'Créer et inviter' }))
  }

  test('compte créé : la fenêtre se ferme', async () => {
    setInertiaOutcome('success')
    const onClose = vi.fn()
    await createUser(onClose)

    expect(formSubmissions[0]).toMatchObject({
      method: 'post',
      url: '/dashboard/super-admin/users',
    })
    expect(onClose).toHaveBeenCalledOnce()
  })

  /** Régression #214 : le refus fermait la fenêtre et vidait la saisie. */
  test('plus de licence : la fenêtre reste ouverte avec la saisie et le motif', async () => {
    setInertiaOutcome('success')
    setPageProps({ flash: { error: 'Limite de 2 licences conseiller atteinte.' } })
    const onClose = vi.fn()
    await createUser(onClose)

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Limite de 2 licences conseiller atteinte.')
    expect(screen.getByRole('textbox', { name: /Nom complet/ })).toHaveValue('Sophie Martin')
  })

  test('parcours clavier : focus sur le premier champ, piégé, Échap rend le focus (#243)', async () => {
    function CreateUserFlow() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Nouvel utilisateur
          </button>
          <CreateUserModal
            isOpen={open}
            onClose={() => setOpen(false)}
            organizations={organizations}
          />
        </>
      )
    }
    const user = userEvent.setup()
    render(<CreateUserFlow />)
    const trigger = screen.getByRole('button', { name: 'Nouvel utilisateur' })
    trigger.focus()
    await user.keyboard('{Enter}')

    const dialog = screen.getByRole('dialog', { name: 'Nouvel utilisateur' })
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Organisation' })).toHaveFocus()
    )
    await expectFocusTrapped(user, dialog)

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  test('envoi en cours : Échap et « Fermer » sans effet (#243)', async () => {
    const onClose = vi.fn()
    await createUser(onClose)

    expect(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled()
    await userEvent.setup().keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })
})
