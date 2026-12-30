import type { ExerciseAnalysisView } from '#shared/types/exercise/analysis'
import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import ExerciseResult from '~/pages/dashboard/candidat/ExerciseResult'
import {
  resetInertiaMock,
  routerSpies,
  setInertiaOutcome,
  setPageProps,
} from '../../../support/inertia_mock'
import { renderWithUser } from '../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

vi.mock('~/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('~/hooks/use_billing', () => ({
  useBilling: () => ({ paymentsEnabled: true, resultsPriceCents: 4900, currency: 'eur' }),
}))

const disc = {
  id: 1,
  type: 'disc' as const,
  date: '2026-05-04T10:00:00.000Z',
  duration: 95,
  data: { D: 4, I: 3, S: 2, C: 1 },
}

const page = (result: object, analysis: ExerciseAnalysisView | null = null) => (
  <ExerciseResult
    result={{ ...disc, ...result } as never}
    exerciseTitle="Diagnostic DISC"
    analysis={analysis}
  />
)

describe('Page de résultat d’un exercice (#236)', () => {
  beforeEach(() => {
    resetInertiaMock()
    setPageProps({ user: { id: 1, role: 'employee' } })
  })

  test('résultat et analyse, avec le lien pour refaire l’exercice', () => {
    renderWithUser(page({ qualitativeAnalysis: 'Un profil dominant.' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Diagnostic DISC' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Refaire l’exercice' })).toHaveAttribute(
      'href',
      '/dashboard/candidat/exercises/disc'
    )
    expect(
      within(screen.getByRole('region', { name: 'Analyse IA' })).getByText('Un profil dominant.')
    ).toBeInTheDocument()
  })

  test.each([
    ['pending', /en cours de génération/],
    ['failed', /n’a pas pu être générée.*Terminez de nouveau l’exercice/],
    ['unavailable', /n’est pas disponible pour le moment/],
  ] as const)('analyse « %s » : état annoncé', (status, message) => {
    renderWithUser(page({}, { status, canLaunch: false }))
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Analyse IA' })).not.toBeInTheDocument()
  })

  test('résultat verrouillé : carte du forfait, ni graphique ni analyse', () => {
    renderWithUser(page({ data: {}, locked: true }))
    expect(screen.getByText('Ce résultat est réservé au forfait')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Analyse IA' })).not.toBeInTheDocument()
  })
})

describe('Page de résultat — plan d’action du ciblage (#236)', () => {
  const action = { id: 'a1', label: 'Appeler', dueDate: '2030-01-15', done: false }
  const targeting = {
    type: 'targeting',
    data: {
      targets: [
        { id: 't1', name: 'AFPA', type: 'Entreprise', actions: [action] },
        { name: 'Ancienne cible', type: 'Entreprise' },
      ],
    },
  }
  const URL = '/dashboard/candidat/exercises/targeting/actions'
  const plan = (name: string) =>
    within(screen.getByRole('region', { name: `Plan d’action pour ${name}` }))

  beforeEach(() => {
    resetInertiaMock()
    setPageProps({ user: { id: 1, role: 'employee' } })
  })

  test('cocher une action l’enregistre pour sa cible', async () => {
    const { user } = renderWithUser(page(targeting))
    await user.click(plan('AFPA').getByRole('checkbox', { name: /Appeler/ }))
    expect(routerSpies.put).toHaveBeenCalledWith(
      URL,
      { target: 'id:t1', actions: [{ ...action, done: true }] },
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('ajouter une action à un résultat d’avant le plan d’action, puis vider la saisie', async () => {
    setInertiaOutcome('success')
    const { user } = renderWithUser(page(targeting))
    const old = plan('Ancienne cible')
    await user.type(old.getByRole('textbox', { name: 'Nouvelle action' }), 'Écrire au recruteur')
    await user.click(old.getByRole('button', { name: 'Ajouter l’action' }))

    const [url, body] = routerSpies.put.mock.calls[0] as [string, any]
    expect(url).toBe(URL)
    expect(body).toEqual({
      target: 'index:1',
      actions: [
        expect.objectContaining({ label: 'Écrire au recruteur', dueDate: null, done: false }),
      ],
    })
    expect(old.getByRole('textbox', { name: 'Nouvelle action' })).toHaveValue('')
  })

  test('refus du serveur : la saisie reste et le motif s’affiche', async () => {
    setInertiaOutcome({ errors: { 'actions.1.label': 'Libellé trop long' } })
    const { user } = renderWithUser(page(targeting))
    await user.type(plan('AFPA').getByRole('textbox', { name: 'Nouvelle action' }), 'Relancer')
    await user.click(plan('AFPA').getByRole('button', { name: 'Ajouter l’action' }))
    expect(plan('AFPA').getByRole('textbox', { name: 'Nouvelle action' })).toHaveValue('Relancer')
    expect(plan('AFPA').getByRole('alert')).toBeInTheDocument()
  })

  test('supprimer une action', async () => {
    const { user } = renderWithUser(page(targeting))
    await user.click(plan('AFPA').getByRole('button', { name: 'Supprimer l’action Appeler' }))
    expect(routerSpies.put).toHaveBeenCalledWith(
      URL,
      { target: 'id:t1', actions: [] },
      expect.anything()
    )
  })
})
