import { screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { SupportPlanStepActions } from '~/components/dashboard/advisor/employees/detail/SupportPlanStepActions'
import { renderWithUser } from '../../../../../support/render'
import { planStep } from './fixtures'

function renderActions(isLocked: boolean) {
  const handlers = { onToggleLock: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() }
  const parentClick = vi.fn()
  const step = planStep({ isLocked })
  const utils = renderWithUser(
    <div onClick={parentClick}>
      <SupportPlanStepActions step={step} {...handlers} />
    </div>
  )
  return { ...utils, ...handlers, parentClick, step }
}

describe('SupportPlanStepActions', () => {
  test('étape ouverte : verrouiller, modifier, supprimer sans remonter le clic', async () => {
    const { user, onToggleLock, onEdit, onDelete, parentClick, step } = renderActions(false)

    await user.click(screen.getByTitle('Verrouiller'))
    await user.click(screen.getByTitle('Modifier'))
    await user.click(screen.getByTitle('Supprimer'))

    expect(onToggleLock).toHaveBeenCalledWith(step)
    expect(onEdit).toHaveBeenCalledWith(step)
    expect(onDelete).toHaveBeenCalledWith(step)
    expect(parentClick).not.toHaveBeenCalled()
  })

  test('étape verrouillée : propose de déverrouiller', () => {
    renderActions(true)
    expect(screen.getByTitle('Déverrouiller')).toBeInTheDocument()
    expect(screen.queryByTitle('Verrouiller')).not.toBeInTheDocument()
  })

  // Non-régression : masquées au repos, elles étaient invisibles sur écran tactile.
  test('les actions sont visibles sans survol et nomment le RDV', () => {
    renderActions(false)
    for (const name of ['Verrouiller le RDV 1', 'Modifier le RDV 1', 'Supprimer le RDV 1']) {
      const button = screen.getByRole('button', { name })
      expect(button).toHaveClass('h-10', 'w-10')
      expect(button.closest('[class*="opacity-0"]')).toBeNull()
    }
  })
})
