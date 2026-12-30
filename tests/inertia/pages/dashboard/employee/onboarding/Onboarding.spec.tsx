import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import CandidatOnboarding from '~/pages/dashboard/employee/onboarding/Onboarding'
import {
  resetInertiaMock,
  routerSpies,
  setInertiaOutcome,
  setPageProps,
} from '../../../../support/inertia_mock'
import { makeEmployee } from '../../../../support/factories'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../support/inertia_mock')
  return inertiaMock()
})
vi.mock('~/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('~/components/onboarding/OnboardingFlow', () => ({
  default: ({
    employee,
    onComplete,
    errors,
    refusal,
    isSaving,
  }: {
    employee: { name: string }
    onComplete: (e: unknown) => void
    errors: Record<string, string>
    refusal: string | null
    isSaving: boolean
  }) => (
    <button
      type="button"
      data-errors={JSON.stringify(errors)}
      data-refusal={refusal}
      data-saving={isSaving}
      onClick={() =>
        onComplete({
          ...employee,
          name: 'Camille M.',
          skills: [{ id: 1, name: ' SQL ', level: 4 }],
          experiences: [],
          educations: [],
        })
      }
    >
      Terminer l’onboarding de {employee.name}
    </button>
  ),
}))

describe('Onboarding candidat (page)', () => {
  beforeEach(() => resetInertiaMock())

  test('à la fin du parcours : PUT du profil, la redirection vient du serveur', async () => {
    setInertiaOutcome('success')
    render(<CandidatOnboarding employee={makeEmployee({ onboarded: false })} pendingEmail={null} />)

    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: /Terminer l’onboarding de Camille Martin/ }))

    expect(routerSpies.put).toHaveBeenCalledWith(
      '/dashboard/candidat/onboarding',
      expect.objectContaining({
        name: 'Camille M.',
        skills: [{ name: 'SQL', level: 4 }],
        experiences: [],
        educations: [],
      }),
      expect.objectContaining({ preserveState: true })
    )
    // Le serveur active la fiche lui-même (#214).
    expect(routerSpies.put.mock.calls[0][1]).not.toHaveProperty('onboarded')
    expect(routerSpies.visit).not.toHaveBeenCalled()
  })

  const finish = async () => {
    render(<CandidatOnboarding employee={makeEmployee({ onboarded: false })} pendingEmail={null} />)
    const button = screen.getByRole('button', { name: /Terminer l’onboarding/ })
    await userEvent.setup().click(button)
    return button
  }

  // Non-régression #226 : sans `onError`, un envoi refusé ne montrait rien.
  test('envoi refusé par la validation : les erreurs arrivent au parcours', async () => {
    setInertiaOutcome({ errors: { 'experiences.0.startDate': 'Indiquez la date de début.' } })
    const button = await finish()

    expect(JSON.parse(button.dataset.errors!)).toEqual({
      'experiences.0.startDate': 'Indiquez la date de début.',
    })
    expect(button).toHaveAttribute('data-saving', 'false')
  })

  /** Régression #214 : le retour au tableau de bord effaçait le motif et la saisie. */
  test('activation refusée (motif en flash) : on reste sur la page, le motif arrive au parcours', async () => {
    setPageProps({ flash: { error: 'Le plafond de candidats du cabinet est atteint.' } })
    setInertiaOutcome('success')
    const button = await finish()

    expect(button).toHaveAttribute(
      'data-refusal',
      'Le plafond de candidats du cabinet est atteint.'
    )
    expect(routerSpies.visit).not.toHaveBeenCalled()
  })

  test('signale l’envoi en cours', async () => {
    expect(await finish()).toHaveAttribute('data-saving', 'true')
  })

  test('particulier non vérifié : son adresse se corrige sans quitter le parcours (#236)', async () => {
    setPageProps({
      user: {
        id: 7,
        name: 'Camille Martin',
        email: 'camile@example.com',
        role: 'employee',
        accountType: 'b2c',
        emailVerified: false,
      },
    })
    render(<CandidatOnboarding employee={makeEmployee({ onboarded: false })} pendingEmail={null} />)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'La corriger' }))
    const dialog = screen.getByRole('dialog', { name: 'Corriger mon adresse e-mail' })
    expect(within(dialog).getByText(/camile@example.com/)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Terminer l’onboarding/ })).toBeInTheDocument()
  })

  test('sans adresse à vérifier : pas de bandeau', () => {
    render(<CandidatOnboarding employee={makeEmployee({ onboarded: false })} pendingEmail={null} />)
    expect(screen.queryByRole('button', { name: 'La corriger' })).not.toBeInTheDocument()
  })
})
