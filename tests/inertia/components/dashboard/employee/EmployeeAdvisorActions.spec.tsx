import { beforeEach, describe, expect, test, vi } from 'vitest'
import { screen, within } from '@testing-library/react'

import { EmployeeAdvisorActions } from '~/components/dashboard/employee/EmployeeAdvisorActions'
import { resetInertiaMock, routerSpies } from '../../../support/inertia_mock'
import { renderWithUser } from '../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

describe('EmployeeAdvisorActions (#72)', () => {
  beforeEach(() => resetInertiaMock())

  test('renvoyer l’invitation : visible tant que le candidat n’est pas onboardé', async () => {
    const { user } = renderWithUser(
      <EmployeeAdvisorActions
        employeeId="5"
        accountType="b2b"
        status="onboarding"
        onboarded={false}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Renvoyer l’invitation' }))

    expect(routerSpies.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/5/onboarding/resend',
      {},
      { preserveScroll: true }
    )
  })

  test('pas de renvoi d’invitation pour un candidat déjà onboardé', () => {
    renderWithUser(
      <EmployeeAdvisorActions employeeId="5" accountType="b2b" status="active" onboarded />
    )

    expect(screen.queryByRole('button', { name: 'Renvoyer l’invitation' })).not.toBeInTheDocument()
  })

  test('archiver demande confirmation puis poste sur /archive', async () => {
    const { user } = renderWithUser(
      <EmployeeAdvisorActions employeeId="5" accountType="b2b" status="active" onboarded />
    )

    await user.click(screen.getByRole('button', { name: 'Archiver' }))
    expect(routerSpies.post).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Archiver' }))

    expect(routerSpies.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/5/archive',
      {},
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('annuler l’archivage ne poste rien', async () => {
    const { user } = renderWithUser(
      <EmployeeAdvisorActions employeeId="5" accountType="b2b" status="active" onboarded />
    )

    await user.click(screen.getByRole('button', { name: 'Archiver' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }))

    expect(routerSpies.post).not.toHaveBeenCalled()
  })

  test('une fiche archivée propose Restaurer, sans confirmation', async () => {
    const { user } = renderWithUser(
      <EmployeeAdvisorActions employeeId="5" accountType="b2b" status="archived" onboarded />
    )

    expect(screen.queryByRole('button', { name: 'Archiver' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Restaurer' }))

    expect(routerSpies.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/5/restore',
      {},
      { preserveScroll: true }
    )
  })

  test('fiche archivée jamais activée : pas de renvoi d’invitation (#213)', () => {
    renderWithUser(
      <EmployeeAdvisorActions
        employeeId="5"
        accountType="b2b"
        status="archived"
        onboarded={false}
      />
    )

    expect(screen.queryByRole('button', { name: 'Renvoyer l’invitation' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restaurer' })).toBeInTheDocument()
  })

  test('la confirmation annonce la coupure d’accès et la restauration possible (#213)', async () => {
    const { user } = renderWithUser(
      <EmployeeAdvisorActions employeeId="5" accountType="b2b" status="active" onboarded />
    )

    await user.click(screen.getByRole('button', { name: 'Archiver' }))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('ne pourra plus se connecter')
    expect(dialog).toHaveTextContent('ni notification ni e-mail')
    expect(dialog).toHaveTextContent('aucune donnée n’est supprimée')
    expect(dialog).toHaveTextContent('s’il reste une licence libre')
  })

  test('particulier : la confirmation dit qu’il garde son accès (#213)', async () => {
    const { user } = renderWithUser(
      <EmployeeAdvisorActions employeeId="5" accountType="b2c" status="active" onboarded />
    )

    await user.click(screen.getByRole('button', { name: 'Archiver' }))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('garde son accès à son espace et ses notifications')
    expect(dialog).not.toHaveTextContent('ne pourra plus se connecter')
  })
})
