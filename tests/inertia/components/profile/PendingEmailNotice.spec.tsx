import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { PendingEmailNotice } from '~/components/profile/PendingEmailNotice'
import { resetInertiaMock, routerSpies } from '../../support/inertia_mock'
import { renderWithUser } from '../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

describe('PendingEmailNotice', () => {
  beforeEach(() => resetInertiaMock())

  test('annonce l’adresse en attente de confirmation', () => {
    render(<PendingEmailNotice pendingEmail="neuve@example.com" cancelUrl="/annuler" />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Confirmation en attente pour neuve@example.com : cliquez sur le lien reçu'
    )
  })

  test('annule sur la route fournie, en conservant le défilement', async () => {
    const { user } = renderWithUser(
      <PendingEmailNotice pendingEmail="neuve@example.com" cancelUrl="/annuler" />
    )

    await user.click(screen.getByRole('button', { name: 'Annuler la demande' }))

    expect(routerSpies.delete).toHaveBeenCalledWith(
      '/annuler',
      expect.objectContaining({ preserveScroll: true })
    )
  })
})
