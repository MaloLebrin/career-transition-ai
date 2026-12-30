import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { DeleteOrganizationModal } from '../../../../../inertia/components/dashboard/admin/DeleteOrganizationModal'
import { resetInertiaMock, routerSpies } from '../../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

const ORGANIZATION = { id: 7, name: 'Cabinet Horizon' }

function setup() {
  const onClose = vi.fn()
  render(<DeleteOrganizationModal organization={ORGANIZATION} onClose={onClose} />)
  return { onClose, user: userEvent.setup() }
}

function lastVisit() {
  return routerSpies.delete.mock.calls.at(-1)![1] as {
    onSuccess: (page: unknown) => void
    onFinish: () => void
  }
}

describe('DeleteOrganizationModal (#229)', () => {
  beforeEach(() => resetInertiaMock())

  test('fermée sans organisation', () => {
    render(<DeleteOrganizationModal organization={null} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('nomme l’organisation et place le focus sur « Annuler »', async () => {
    setup()
    expect(
      screen.getByRole('dialog', { name: 'Supprimer cette organisation ?' })
    ).toHaveAccessibleDescription(/« Cabinet Horizon » sera supprimée définitivement/)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus())
  })

  test('« Annuler » et Échap ferment sans rien supprimer', async () => {
    const { onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(routerSpies.delete).not.toHaveBeenCalled()
  })

  test('envoi en cours : une seule requête, la modale ne se ferme pas', async () => {
    const { onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Supprimer' }))
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    expect(routerSpies.delete).toHaveBeenCalledTimes(1)
  })

  test('acceptée : la modale se ferme', async () => {
    const { onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Supprimer' }))
    act(() => {
      lastVisit().onSuccess({ props: { flash: {} } })
      lastVisit().onFinish()
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('refusée par le serveur : la modale reste ouverte avec le motif', async () => {
    const { onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Supprimer' }))
    act(() => {
      lastVisit().onSuccess({ props: { flash: { error: 'Organisation non vide.' } } })
      lastVisit().onFinish()
    })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Organisation non vide.')
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled()
  })
})
