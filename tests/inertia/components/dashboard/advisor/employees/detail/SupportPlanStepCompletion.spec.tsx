import { screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { SupportPlanStepCompletion } from '~/components/dashboard/advisor/employees/detail/SupportPlanStepCompletion'
import { renderWithUser } from '../../../../../support/render'
import { planStep } from './fixtures'

describe('SupportPlanStepCompletion (#219)', () => {
  test('étape sans exercice : valider, puis rouvrir', async () => {
    const onToggleCompleted = vi.fn()
    const pending = planStep({ sortOrder: 1 })
    const { user, rerender } = renderWithUser(
      <SupportPlanStepCompletion step={pending} onToggleCompleted={onToggleCompleted} />
    )
    await user.click(screen.getByRole('button', { name: 'Valider le RDV 2' }))
    expect(onToggleCompleted).toHaveBeenCalledWith(pending)

    rerender(
      <SupportPlanStepCompletion
        step={planStep({ sortOrder: 1, completed: true })}
        onToggleCompleted={onToggleCompleted}
      />
    )
    expect(screen.getByRole('button', { name: 'Rouvrir le RDV 2' })).toBeInTheDocument()
  })

  test('étape avec exercices : validation calculée, aucune action', () => {
    renderWithUser(
      <SupportPlanStepCompletion
        step={planStep({ associatedExercises: ['disc'] })}
        onToggleCompleted={vi.fn()}
      />
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
