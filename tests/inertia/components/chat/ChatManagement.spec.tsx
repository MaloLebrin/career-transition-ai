import { act, fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { ChatManagement } from '~/components/chat/ChatManagement'
import type { ChatManagementView } from '#shared/types/chat/views'
import { makeChatManagement } from '../../support/factories'
import { resetInertiaMock, routerSpies } from '../../support/inertia_mock'
import { renderWithUser } from '../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

function setup(overrides: Partial<ChatManagementView> = {}) {
  return renderWithUser(
    <ChatManagement
      conversationId={12}
      candidateLabel="Candidat #7"
      management={makeChatManagement(overrides)}
    />
  )
}

const dialog = () => within(screen.getByRole('dialog'))

describe('ChatManagement (#216)', () => {
  beforeEach(() => resetInertiaMock())

  test('libérer demande confirmation puis poste sur /release', async () => {
    const { user } = setup()
    expect(screen.getByText('Nadia Experte')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Libérer' }))
    expect(routerSpies.post).not.toHaveBeenCalled()
    await user.click(dialog().getByRole('button', { name: 'Libérer' }))

    expect(routerSpies.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/chat/12/release',
      {},
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('annuler n’envoie rien', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Libérer' }))
    await user.click(dialog().getByRole('button', { name: 'Annuler' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(routerSpies.post).not.toHaveBeenCalled()
  })

  test('transférer : destinataire obligatoire, confirmation nominative, POST /transfer', async () => {
    const { user } = setup()
    expect(screen.getByRole('button', { name: 'Transférer' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Transférer la conversation à'), {
      target: { value: '8' },
    })
    await user.click(screen.getByRole('button', { name: 'Transférer' }))
    expect(dialog().getByText('Omar Relais répondra désormais à Candidat #7.')).toBeInTheDocument()
    await user.click(dialog().getByRole('button', { name: 'Transférer' }))

    expect(routerSpies.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/chat/12/transfer',
      { expertUserId: 8 },
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('candidat suivi par la fiche : pas de « Libérer », le transfert annonce la fiche', async () => {
    const { user } = setup({ canRelease: false, movesRecord: true })
    expect(screen.queryByRole('button', { name: 'Libérer' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Transférer la conversation à'), {
      target: { value: '8' },
    })
    await user.click(screen.getByRole('button', { name: 'Transférer' }))

    expect(dialog().getByText(/La fiche du candidat lui est aussi confiée/)).toBeInTheDocument()
  })

  test('file d’attente et aucun autre expert : rien à faire', () => {
    setup({ expertName: null, canRelease: false, targets: [] })

    expect(screen.getByText('Dans la file d’attente')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test('un refus du serveur s’affiche et garde la sélection', async () => {
    const { user } = setup()
    const picker = screen.getByLabelText('Transférer la conversation à')
    fireEvent.change(picker, { target: { value: '8' } })
    await user.click(screen.getByRole('button', { name: 'Transférer' }))
    await user.click(dialog().getByRole('button', { name: 'Transférer' }))

    const options = routerSpies.post.mock.calls.at(-1)![2]
    act(() => {
      options.onSuccess({ props: { flash: { error: 'Expert non éligible.' } } })
      options.onFinish()
    })

    expect(screen.getByRole('alert')).toHaveTextContent('Expert non éligible.')
    expect(picker).toHaveValue('8')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
