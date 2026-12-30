import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { EmployeeDetailHeader } from '~/components/dashboard/advisor/employees/detail/EmployeeDetailHeader'
import type { Employee } from '~/types/employee'
import { resetInertiaMock } from '../../../../../support/inertia_mock'
import { renderWithUser } from '../../../../../support/render'
import { planStep } from './fixtures'

const pdf = vi.hoisted(() => ({ generateComprehensivePDF: vi.fn() }))

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../../support/inertia_mock')
  return inertiaMock()
})
vi.mock('~/services/pdf_service', () => pdf)

const employee = (overrides: Partial<Employee> = {}) =>
  ({
    id: 5,
    name: 'Camille Martin',
    currentRole: 'Comptable',
    status: 'active',
    onboarded: true,
    accountType: 'b2b',
    plan: [planStep({ completed: true })],
    exercises: [],
    skills: [],
    ...overrides,
  }) as unknown as Employee

describe('EmployeeDetailHeader', () => {
  beforeEach(() => {
    resetInertiaMock()
    pdf.generateComprehensivePDF.mockReset()
  })

  test('identité, liens et actions du conseiller', () => {
    renderWithUser(<EmployeeDetailHeader employeeId="5" employee={employee()} />)
    expect(screen.getByRole('heading', { name: 'Camille Martin' })).toBeInTheDocument()
    expect(screen.getByText('C')).toBeInTheDocument()
    expect(screen.getByText('Comptable')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir le profil' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees/5/profile'
    )
    expect(screen.getByRole('link', { name: 'Synthèse' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees/5/synthesis'
    )
    expect(screen.getByRole('link', { name: /Télécharger le dossier/ })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees/5/dossier'
    )
    expect(screen.getByRole('button', { name: 'Archiver' })).toBeInTheDocument()
  })

  test('particulier : la confirmation d’archivage reprend son type de compte (#213)', async () => {
    const { user } = renderWithUser(
      <EmployeeDetailHeader employeeId="5" employee={employee({ accountType: 'b2c' })} />
    )
    await user.click(screen.getByRole('button', { name: 'Archiver' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Ce particulier garde son accès')
  })

  test('rapport expert désactivé tant qu’aucune étape n’est validée', () => {
    renderWithUser(
      <EmployeeDetailHeader employeeId="5" employee={employee({ plan: [planStep()] })} />
    )
    expect(screen.getByRole('button', { name: /Rapport Expert/ })).toBeDisabled()
  })

  test('rapport expert : génère le PDF, message en ligne en cas d’erreur', async () => {
    const candidate = employee()
    const { user } = renderWithUser(<EmployeeDetailHeader employeeId="5" employee={candidate} />)

    await user.click(screen.getByRole('button', { name: /Rapport Expert/ }))
    await waitFor(() => expect(pdf.generateComprehensivePDF).toHaveBeenCalledWith(candidate))

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('KO')
    pdf.generateComprehensivePDF.mockRejectedValueOnce(failure)
    await user.click(screen.getByRole('button', { name: /Rapport Expert/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Le rapport PDF n’a pas pu être généré.'
    )
    // L'erreur réelle reste journalisée pour le diagnostic.
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), failure)
    consoleError.mockRestore()

    // Un nouvel essai réussi efface le message.
    await user.click(screen.getByRole('button', { name: /Rapport Expert/ }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})
