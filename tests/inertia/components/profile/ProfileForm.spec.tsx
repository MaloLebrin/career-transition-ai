import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

import { ProfileForm } from '~/components/profile/ProfileForm'
import type { UserSession } from '~/types/auth'
import {
  formSubmissions,
  resetInertiaMock,
  routerSpies,
  setInertiaOutcome,
} from '../../support/inertia_mock'
import { renderWithUser } from '../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../support/inertia_mock')
  return inertiaMock()
})

const advisor: UserSession = {
  id: 12,
  organizationId: 3,
  email: 'claire@example.com',
  name: 'Claire Conseil',
  role: 'advisor',
  accountType: null,
  emailVerified: true,
}

const emailInput = () => screen.getByLabelText(/^Email professionnel/, { selector: 'input' })
const passwordInput = () => screen.queryByLabelText(/^Mot de passe actuel/, { selector: 'input' })
const save = () => screen.getByRole('button', { name: 'Mettre à jour mon profil' })

describe('ProfileForm (#143)', () => {
  beforeEach(() => resetInertiaMock())

  test('prévient qu’une nouvelle adresse doit être confirmée par lien', () => {
    render(<ProfileForm user={advisor} setSuccess={() => {}} />)

    expect(screen.getByText(/qu’après un clic sur le lien de confirmation/)).toBeInTheDocument()
    expect(screen.queryByText(/Confirmation en attente/)).not.toBeInTheDocument()
  })

  test('affiche l’adresse en attente de confirmation', () => {
    render(<ProfileForm user={advisor} setSuccess={() => {}} pendingEmail="neuve@example.com" />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Confirmation en attente pour neuve@example.com'
    )
  })

  test('envoie la nouvelle adresse puis remet l’adresse actuelle dans le champ', async () => {
    setInertiaOutcome('success')
    const setSuccess = vi.fn()
    const { user } = renderWithUser(<ProfileForm user={advisor} setSuccess={setSuccess} />)
    const email = screen.getByLabelText(/^Email professionnel/, { selector: 'input' })

    await user.clear(email)
    await user.type(email, 'neuve@example.com')
    await user.type(passwordInput()!, 'actuel')
    await user.click(screen.getByRole('button', { name: 'Mettre à jour mon profil' }))

    expect(formSubmissions.at(-1)).toMatchObject({
      method: 'put',
      url: '/dashboard/conseiller/profile',
      data: { name: 'Claire Conseil', email: 'neuve@example.com', current_password: 'actuel' },
    })
    await waitFor(() => expect(setSuccess).toHaveBeenCalledWith(true))
    expect(email).toHaveValue('claire@example.com')
    expect(passwordInput()).not.toBeInTheDocument()
  })

  test('nom seul modifié : le mot de passe n’est pas demandé', async () => {
    const { user } = renderWithUser(<ProfileForm user={advisor} setSuccess={() => {}} />)

    await user.type(screen.getByLabelText(/^Nom complet/, { selector: 'input' }), '-Martin')
    expect(passwordInput()).not.toBeInTheDocument()
    await user.click(save())

    expect(formSubmissions.at(-1)).toMatchObject({
      data: { name: 'Claire Conseil-Martin', email: 'claire@example.com', current_password: '' },
    })
  })

  test('adresse remise à l’actuelle, casse ignorée : le mot de passe saisi est oublié', async () => {
    const { user } = renderWithUser(<ProfileForm user={advisor} setSuccess={() => {}} />)
    await user.type(emailInput(), 'x')
    expect(passwordInput()).toBeRequired()
    await user.type(passwordInput()!, 'actuel')

    await user.clear(emailInput())
    await user.type(emailInput(), 'Claire@example.com')
    expect(passwordInput()).not.toBeInTheDocument()
    await user.click(save())

    expect(formSubmissions.at(-1)?.data).toMatchObject({ current_password: '' })
  })

  test('mot de passe refusé : erreur sous le champ, vidé, sans message de succès', async () => {
    setInertiaOutcome({ errors: { current_password: 'Le mot de passe actuel est incorrect.' } })
    const setSuccess = vi.fn()
    const { user } = renderWithUser(<ProfileForm user={advisor} setSuccess={setSuccess} />)
    await user.type(emailInput(), 'x')
    await user.type(passwordInput()!, 'pas-le-bon')
    await user.click(save())

    expect(passwordInput()).toHaveAccessibleDescription('Le mot de passe actuel est incorrect.')
    expect(passwordInput()).toHaveValue('')
    expect(emailInput()).toHaveValue('claire@example.comx')
    expect(setSuccess).not.toHaveBeenCalled()
  })

  test('annule la demande en cours, sans soumettre le formulaire', async () => {
    const { user } = renderWithUser(
      <ProfileForm user={advisor} setSuccess={() => {}} pendingEmail="neuve@example.com" />
    )

    await user.click(screen.getByRole('button', { name: 'Annuler la demande' }))

    expect(routerSpies.delete).toHaveBeenCalledWith(
      '/dashboard/conseiller/profile/email-change',
      expect.objectContaining({ preserveScroll: true })
    )
    expect(formSubmissions).toHaveLength(0)
  })

  test('pas de bouton d’annulation sans demande en cours', () => {
    render(<ProfileForm user={advisor} setSuccess={() => {}} />)

    expect(screen.queryByRole('button', { name: 'Annuler la demande' })).not.toBeInTheDocument()
  })
})
