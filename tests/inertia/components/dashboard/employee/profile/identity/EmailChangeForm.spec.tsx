import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import {
  CANDIDATE_EMAIL_CHANGE_URL,
  EmailChangeForm,
} from '~/components/dashboard/employee/profile/identity/EmailChangeForm'
import {
  formSubmissions,
  resetInertiaMock,
  routerSpies,
  setInertiaOutcome,
} from '../../../../../support/inertia_mock'
import { renderWithUser } from '../../../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../../support/inertia_mock')
  return inertiaMock()
})

const input = () => screen.getByLabelText(/^Nouvelle adresse e-mail/, { selector: 'input' })
const password = () => screen.getByLabelText(/^Mot de passe actuel/, { selector: 'input' })
const submit = () => screen.getByRole('button', { name: /Envoyer le lien de confirmation/ })

describe('EmailChangeForm', () => {
  beforeEach(() => resetInertiaMock())

  test('affiche l’adresse actuelle et prévient qu’un clic de confirmation est nécessaire', () => {
    render(<EmailChangeForm currentEmail="camille@example.com" />)

    expect(screen.getByText('camille@example.com')).toBeInTheDocument()
    expect(screen.getByText(/qu’après un clic sur le lien de confirmation/)).toBeInTheDocument()
    expect(submit()).toBeDisabled()
    expect(screen.queryByText(/Confirmation en attente/)).not.toBeInTheDocument()
  })

  test('demande le changement puis vide le champ', async () => {
    setInertiaOutcome('success')
    const { user } = renderWithUser(<EmailChangeForm currentEmail="camille@example.com" />)

    await user.type(input(), 'neuve@example.com')
    expect(submit()).toBeDisabled()
    expect(password()).toHaveAttribute('autocomplete', 'current-password')
    await user.type(password(), 'actuel')
    await user.click(submit())

    expect(formSubmissions.at(-1)).toMatchObject({
      method: 'post',
      url: CANDIDATE_EMAIL_CHANGE_URL,
      data: { email: 'neuve@example.com', current_password: 'actuel' },
      options: { preserveScroll: true },
    })
    await waitFor(() => expect(input()).toHaveValue(''))
    expect(password()).toHaveValue('')
  })

  test('montre la demande en cours et l’annule sur la route du candidat', async () => {
    const { user } = renderWithUser(
      <EmailChangeForm currentEmail="camille@example.com" pendingEmail="neuve@example.com" />
    )

    expect(screen.getByRole('status')).toHaveTextContent('neuve@example.com')
    await user.click(screen.getByRole('button', { name: 'Annuler la demande' }))

    expect(routerSpies.delete).toHaveBeenCalledWith(
      CANDIDATE_EMAIL_CHANGE_URL,
      expect.objectContaining({ preserveScroll: true })
    )
    expect(formSubmissions).toHaveLength(0)
  })

  test('affiche le refus du serveur et le quota atteint, sans vider le champ', async () => {
    setInertiaOutcome({ errors: { email: 'Cette adresse est déjà utilisée.' } })
    const { user } = renderWithUser(<EmailChangeForm currentEmail="camille@example.com" />)
    await user.type(input(), 'prise@example.com')
    await user.type(password(), 'actuel')
    await user.click(submit())

    expect(screen.getByText('Cette adresse est déjà utilisée.')).toBeInTheDocument()
    expect(input()).toHaveValue('prise@example.com')

    setInertiaOutcome({ errors: { rateLimit: 'Trop de tentatives.' } })
    await user.type(password(), 'actuel')
    await user.click(submit())
    expect(screen.getByRole('alert')).toHaveTextContent('Trop de tentatives.')
  })

  test('mot de passe refusé : erreur sous le champ, vidé, l’adresse saisie reste', async () => {
    setInertiaOutcome({ errors: { current_password: 'Le mot de passe actuel est incorrect.' } })
    const { user } = renderWithUser(<EmailChangeForm currentEmail="camille@example.com" />)

    await user.type(input(), 'neuve@example.com')
    await user.type(password(), 'pas-le-bon')
    await user.click(submit())

    expect(password()).toHaveAccessibleDescription('Le mot de passe actuel est incorrect.')
    expect(password()).toHaveValue('')
    expect(input()).toHaveValue('neuve@example.com')
  })
})
