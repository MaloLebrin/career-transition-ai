import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { RemoveExpertModal } from '~/components/dashboard/admin/RemoveExpertModal'
import { resetInertiaMock, routerSpies } from '../../../support/inertia_mock'
import { renderWithUser } from '../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

const CANDIDATE = { id: 1, name: 'Camille Durand', expert: { id: 7, name: 'Nadia Experte' } }

function setup() {
  const onClose = vi.fn()
  const { user } = renderWithUser(<RemoveExpertModal candidate={CANDIDATE} onClose={onClose} />)
  return { onClose, user }
}

function settle(flash: Record<string, string>) {
  const visit = routerSpies.delete.mock.calls.at(-1)![1] as {
    onSuccess: (page: unknown) => void
    onFinish: () => void
  }
  act(() => {
    visit.onSuccess({ props: { flash } })
    visit.onFinish()
  })
}

describe('RemoveExpertModal (#236)', () => {
  beforeEach(() => resetInertiaMock())

  test('fermée sans particulier ou sans expert', () => {
    const { rerender } = render(<RemoveExpertModal candidate={null} onClose={vi.fn()} />)
    rerender(<RemoveExpertModal candidate={{ ...CANDIDATE, expert: null }} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('explique les conséquences, focus sur « Annuler »', async () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'Retirer l’expert ?' })).toHaveAccessibleDescription(
      /Nadia Experte n’aura plus accès.*file commune.*Rien n’est supprimé/
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus())
  })

  test('confirme avec l’expert affiché, puis se ferme', async () => {
    const { onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Retirer l’expert' }))
    expect(routerSpies.delete).toHaveBeenCalledWith(
      '/dashboard/super-admin/b2c/1/expert',
      expect.objectContaining({ data: { currentExpertUserId: 7 }, preserveScroll: true })
    )
    expect(onClose).not.toHaveBeenCalled()
    settle({})
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('refusé par le serveur : reste ouverte avec le motif', async () => {
    const { onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Retirer l’expert' }))
    settle({ error: 'L’expert a changé entre-temps.' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('L’expert a changé entre-temps.')
  })
})
