import { screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { SupportPlanRoadmap } from '~/components/dashboard/advisor/employees/detail/SupportPlanRoadmap'
import { renderWithUser } from '../../../../../support/render'
import { exerciseResult, planStep } from './fixtures'

describe('SupportPlanRoadmap', () => {
  test('une carte par étape ; lien résultats seulement si un exercice associé est fait', async () => {
    const handlers = {
      onAddStep: vi.fn(),
      onToggleLock: vi.fn(),
      onToggleCompleted: vi.fn(),
      onEditStep: vi.fn(),
      onDeleteStep: vi.fn(),
    }
    const withResults = planStep({ id: 10, sortOrder: 0, associatedExercises: ['values'] })
    const pending = planStep({ id: 11, sortOrder: 1, associatedExercises: ['disc'] })
    const { user } = renderWithUser(
      <SupportPlanRoadmap
        employeeId="5"
        plan={[withResults, pending]}
        results={[
          exerciseResult({ type: 'VALUES' as never }),
          // #219 : un brouillon ne donne pas de résultat à voir.
          exerciseResult({ id: 2, type: 'DISC' as never, status: 'draft' }),
        ]}
        {...handlers}
      />
    )

    const card = (name: string) =>
      screen.getByRole('heading', { name }).closest('.group') as HTMLElement
    expect(within(card('RDV 1')).getByRole('link', { name: /Voir les résultats/ })).toBeVisible()
    expect(within(card('RDV 2')).getByText('1 exercice associé')).toBeInTheDocument()
    expect(screen.getByText('Résultats des exercices')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Ajouter un RDV/ }))
    expect(handlers.onAddStep).toHaveBeenCalled()
    await user.click(within(card('RDV 2')).getByTitle('Modifier'))
    expect(handlers.onEditStep).toHaveBeenCalledWith(pending)
  })

  test('lecture seule : aucune action que le serveur refuserait (#218)', () => {
    renderWithUser(
      <SupportPlanRoadmap
        employeeId="5"
        plan={[planStep()]}
        results={[]}
        canManage={false}
        onAddStep={vi.fn()}
        onToggleLock={vi.fn()}
        onToggleCompleted={vi.fn()}
        onEditStep={vi.fn()}
        onDeleteStep={vi.fn()}
      />
    )
    expect(screen.getByRole('heading', { name: 'RDV 1' })).toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toEqual([])
  })
})
