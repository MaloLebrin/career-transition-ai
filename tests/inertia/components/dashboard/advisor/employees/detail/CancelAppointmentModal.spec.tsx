import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { CancelAppointmentModal } from '~/components/dashboard/advisor/employees/detail/CancelAppointmentModal'
import { planStep } from './fixtures'

const setup = (scheduledAt: string, refusal: string | null = null) => {
  const handlers = { onConfirm: vi.fn(), onClose: vi.fn() }
  render(
    <CancelAppointmentModal
      step={planStep({ sortOrder: 1, scheduledAt })}
      isLoading={false}
      refusal={refusal}
      {...handlers}
    />
  )
  return handlers
}

describe('CancelAppointmentModal (#237)', () => {
  test('à venir : prévient que le candidat sera informé, deux boutons sans ambiguïté', () => {
    const { onConfirm, onClose } = setup('2999-01-01T09:00:00.000Z')
    expect(screen.getByRole('dialog', { name: 'Annuler le RDV 2 ?' })).toHaveTextContent(
      'Le candidat en sera prévenu.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Garder le rendez-vous' }))
    expect(onClose).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler le rendez-vous' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  test('passé : aucune notification annoncée ; un refus s’affiche', () => {
    setup('2020-01-01T09:00:00.000Z', 'Ce statut a changé.')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('prévenu')
    expect(screen.getByRole('alert')).toHaveTextContent('Ce statut a changé.')
  })
})
