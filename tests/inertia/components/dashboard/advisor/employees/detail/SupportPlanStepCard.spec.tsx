import { formatDateTimeFR } from '#shared/helpers/date'
import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { SupportPlanStepCard } from '~/components/dashboard/advisor/employees/detail/SupportPlanStepCard'
import { planStep } from './fixtures'

const handlers = {
  onToggleLock: vi.fn(),
  onToggleCompleted: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
}

describe('SupportPlanStepCard', () => {
  test('étape validée : statut, numéro, date et consignes', () => {
    render(
      <SupportPlanStepCard
        employeeId="5"
        step={planStep({
          completed: true,
          sortOrder: 2,
          scheduledAt: '2024-03-01T09:00:00.000Z',
          instructions: 'Préparer les valeurs',
        })}
        hasResults
        {...handlers}
      />
    )
    expect(screen.getByText('Validée')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'RDV 3' })).toBeInTheDocument()
    expect(screen.getByText(formatDateTimeFR('2024-03-01T09:00:00.000Z'))).toBeInTheDocument()
    expect(screen.getByText('Préparer les valeurs')).toBeInTheDocument()
    expect(screen.queryByText('Verrouillée')).not.toBeInTheDocument()
  })

  test('étape verrouillée sans ordre : « À faire », badge et RDV 1', () => {
    render(
      <SupportPlanStepCard
        employeeId="5"
        step={planStep({ isLocked: true, sortOrder: null as never })}
        hasResults={false}
        {...handlers}
      />
    )
    expect(screen.getByText('À faire')).toBeInTheDocument()
    expect(screen.getByText('Verrouillée')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'RDV 1' })).toBeInTheDocument()
    expect(screen.getByTitle('Déverrouiller')).toBeInTheDocument()
  })

  test('actions dans la ligne des badges, jamais par-dessus (#202)', () => {
    render(
      <SupportPlanStepCard
        employeeId="5"
        step={planStep({ isLocked: true })}
        hasResults={false}
        {...handlers}
      />
    )
    const actions = screen.getByTitle('Supprimer').parentElement as HTMLElement
    expect(actions.className).not.toContain('absolute')
    // Toujours visibles : un écran tactile n'a pas de survol.
    expect(actions.className).not.toContain('opacity-0')
    expect(actions.parentElement).toContainElement(screen.getByText('Verrouillée'))
  })
})
