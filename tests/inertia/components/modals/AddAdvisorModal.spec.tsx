import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { AddAdvisorModal } from '~/components/modals/AddAdvisorModal'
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
})
