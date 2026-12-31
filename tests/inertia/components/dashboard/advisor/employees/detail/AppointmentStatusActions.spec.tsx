import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { AppointmentStatusActions } from '~/components/dashboard/advisor/employees/detail/AppointmentStatusActions'
import { planStep } from './fixtures'

const names = () => screen.queryAllByRole('button').map((button) => button.textContent)

describe('AppointmentStatusActions (#237)', () => {
  test('à venir : seulement « Annuler » ; passé : terminé, absent, annuler', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <AppointmentStatusActions
        step={planStep({ status: 'scheduled', scheduledAt: '2999-01-01T09:00:00.000Z' })}
        onChange={onChange}
      />
    )
    expect(names()).toEqual(['Annuler'])

    const past = planStep({
      sortOrder: 0,
      status: 'scheduled',
      scheduledAt: '2020-01-01T09:00:00.000Z',
    })
    rerender(<AppointmentStatusActions step={past} onChange={onChange} />)
    expect(names()).toEqual(['Terminé', 'Absent', 'Annuler'])
    fireEvent.click(screen.getByRole('button', { name: 'Absent : RDV 1' }))
    expect(onChange).toHaveBeenCalledWith(past, 'no_show')
  })

  test('étape sans date : rien', () => {
    const { container } = render(
      <AppointmentStatusActions step={planStep({ scheduledAt: undefined })} onChange={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })
})
