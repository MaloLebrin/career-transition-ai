import { beforeEach, describe, expect, test, vi } from 'vitest'
import { screen } from '@testing-library/react'

import { EmployeeStatusCard } from '~/components/dashboard/advisor/employees/detail/EmployeeStatusCard'
import {
  resetInertiaMock,
  routerSpies,
  setInertiaOutcome,
  setPageProps,
} from '../../../../../support/inertia_mock'
import { renderWithUser } from '../../../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../../support/inertia_mock')
  return inertiaMock()
})

const select = () => screen.getByRole('combobox', { name: 'Statut du suivi' })
const save = () => screen.getByRole('button', { name: 'Enregistrer le statut' })

describe('EmployeeStatusCard (#228)', () => {
  beforeEach(() => resetInertiaMock())

  test('propose actif, en pause et terminé, et enregistre le choix', async () => {
    const { user } = renderWithUser(<EmployeeStatusCard employeeId="5" status="active" onboarded />)
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Actif',
      'En pause',
      'Terminé',
    ])
    expect(save()).toBeDisabled()

    await user.selectOptions(select(), 'En pause')
    await user.click(save())

    expect(routerSpies.put).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/5/status',
      { status: 'on-hold' },
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('sans choix en cours, suit le statut enregistré', () => {
    const { rerender } = renderWithUser(
      <EmployeeStatusCard employeeId="5" status="active" onboarded />
    )
    rerender(<EmployeeStatusCard employeeId="5" status="completed" onboarded />)
    expect(select()).toHaveValue('completed')
    expect(save()).toBeDisabled()
  })

  test.each([
    ['archived', true, 'Archivé', /Restaurez la fiche/],
    ['onboarding', false, 'Onboarding', /une fois l’onboarding terminé/],
  ] as const)('fiche %s : statut affiché, sans formulaire', (status, onboarded, label, hint) => {
    renderWithUser(<EmployeeStatusCard employeeId="5" status={status} onboarded={onboarded} />)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByText(hint)).toBeInTheDocument()
  })

  test('un refus du serveur s’affiche et garde le choix', async () => {
    setInertiaOutcome('success')
    setPageProps({ flash: { error: 'Ce candidat est archivé.' } })
    const { user } = renderWithUser(<EmployeeStatusCard employeeId="5" status="active" onboarded />)
    await user.selectOptions(select(), 'Terminé')
    await user.click(save())

    expect(screen.getByRole('alert')).toHaveTextContent('Ce candidat est archivé.')
    expect(select()).toHaveValue('completed')
  })
})
