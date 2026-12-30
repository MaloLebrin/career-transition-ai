import { beforeEach, describe, expect, test, vi } from 'vitest'
import { screen } from '@testing-library/react'

import { RATE_LIMIT_ERROR_KEY } from '#shared/helpers/rate_limit'
import { WaitlistForm } from '~/components/marketing/WaitlistForm'
import { formSubmissions, resetInertiaMock, setInertiaOutcome } from '../../support/inertia_mock'
import { renderWithUser } from '../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

async function join(user: ReturnType<typeof renderWithUser>['user']) {
  await user.type(screen.getByRole('textbox'), 'camille@exemple.test')
  await user.click(screen.getByRole('button', { name: 'Me prévenir' }))
}

describe('WaitlistForm (#227)', () => {
  beforeEach(() => resetInertiaMock())

  test('un seul champ, l’adresse, avec l’information RGPD', () => {
    renderWithUser(<WaitlistForm />)

    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(screen.getByText(/uniquement à vous prévenir/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /politique de confidentialité/ })).toHaveAttribute(
      'href',
      '/confidentialite'
    )
  })

  test('envoie l’adresse seule puis confirme', async () => {
    setInertiaOutcome('success')
    const { user } = renderWithUser(<WaitlistForm />)

    await join(user)

    const submission = formSubmissions.at(-1)!
    expect(submission).toMatchObject({ method: 'post', url: '/contact-requests/waitlist' })
    expect(submission.data).toEqual({ email: 'camille@exemple.test' })
    expect(screen.getByRole('status')).toHaveTextContent('C’est noté !')
  })

  test('limitation de débit : affiche le refus, pas la confirmation', async () => {
    setInertiaOutcome({ errors: { [RATE_LIMIT_ERROR_KEY]: 'Trop de tentatives.' } })
    const { user } = renderWithUser(<WaitlistForm />)

    await join(user)

    expect(screen.getByRole('alert')).toHaveTextContent('Trop de tentatives.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
