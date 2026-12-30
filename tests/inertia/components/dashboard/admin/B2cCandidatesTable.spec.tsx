import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

import { B2cCandidatesTable } from '~/components/dashboard/admin/B2cCandidatesTable'
import type { B2cCandidateRow } from '#shared/types/billing/admin'
import type { PlatformTeamMember } from '#shared/types/expert_request/admin'
import { renderWithUser } from '../../../support/render'
import { resetInertiaMock, routerSpies } from '../../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

const paid: B2cCandidateRow = {
  id: 1,
  name: 'Camille Durand',
  email: 'camille@example.test',
  emailVerified: true,
  createdAt: '2026-10-02T10:00:00.000Z',
  hasPaidAccess: true,
  activePaymentId: 11,
  expert: { id: 7, name: 'Nadia Experte' },
  pendingExpertRequest: false,
}
const free: B2cCandidateRow = {
  ...paid,
  id: 2,
  name: 'Bruno Petit',
  email: 'bruno@example.test',
  emailVerified: false,
  hasPaidAccess: false,
  activePaymentId: null,
  expert: null,
  pendingExpertRequest: true,
}

const experts: PlatformTeamMember[] = [paid.expert!, { id: 8, name: 'Omar Relais' }].map(
  (expert) => ({
    ...expert,
    email: `expert${expert.id}@example.test`,
    role: 'expert',
    assignedCandidatesCount: 2,
    onboardingCompleted: true,
    disabled: false,
  })
)

describe('B2cCandidatesTable (#107)', () => {
  beforeEach(() => resetInertiaMock())

  test('sans particulier : état vide', () => {
    render(<B2cCandidatesTable experts={experts} candidates={[]} />)
    expect(screen.getByRole('status')).toHaveTextContent('Aucun particulier inscrit')
  })

  test('affiche droit, expert, demande en attente et e-mail non vérifié', () => {
    render(<B2cCandidatesTable experts={experts} candidates={[paid, free]} />)

    const rows = within(screen.getByRole('table', { name: 'Particuliers inscrits' }))
      .getAllByRole('row')
      .slice(1)
    expect(rows[0]).toHaveTextContent('Réglé')
    expect(rows[0]).toHaveTextContent('Nadia Experte')
    expect(
      within(rows[0])
        .getAllByRole('button')
        .map((button) => button.textContent)
    ).toEqual(['Changer d’expert', 'Retirer l’expert'])
    expect(rows[1]).toHaveTextContent('Gratuit')
    expect(rows[1]).toHaveTextContent('Demande en attente')
    expect(rows[1]).toHaveTextContent('e-mail non vérifié')
    expect(within(rows[1]).getByRole('button', { name: 'Ouvrir l’accès' })).toBeInTheDocument()
  })

  test('ouvrir l’accès : confirmation puis POST sur la route d’octroi', async () => {
    const { user } = renderWithUser(<B2cCandidatesTable experts={experts} candidates={[free]} />)

    await user.click(screen.getByRole('button', { name: 'Ouvrir l’accès' }))
    expect(
      screen.getByText(/Un paiement manuel à 0 € sera enregistré pour Bruno Petit/)
    ).toBeInTheDocument()
    const confirm = screen.getAllByRole('button', { name: 'Ouvrir l’accès' }).at(-1)!
    await user.click(confirm)

    expect(routerSpies.post).toHaveBeenCalledTimes(1)
    expect(routerSpies.post).toHaveBeenCalledWith(
      '/dashboard/super-admin/b2c/2/entitlement/grant',
      {},
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('expert : chaque action ouvre sa modale, sans rien envoyer (#236)', async () => {
    const { user } = renderWithUser(<B2cCandidatesTable experts={experts} candidates={[paid]} />)

    await user.click(screen.getByRole('button', { name: 'Changer l’expert de Camille Durand' }))
    const change = screen.getByRole('dialog', { name: 'Changer d’expert' })
    await user.click(within(change).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retirer l’expert de Camille Durand' }))
    expect(screen.getByRole('dialog', { name: 'Retirer l’expert ?' })).toBeInTheDocument()
    expect(routerSpies.delete).not.toHaveBeenCalled()
  })
})
