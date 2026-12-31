import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { APPOINTMENT_STATUS_LABELS } from '#shared/constants/appointment'
import { formatDateTimeFR } from '#shared/helpers/date'
import { AppointmentDate } from '~/components/dashboard/steps/AppointmentDate'

const AT = '2027-01-15T09:00:00.000Z'

describe('AppointmentDate (#237)', () => {
  test('planifié : la date seule', () => {
    const { container } = render(<AppointmentDate scheduledAt={AT} status="scheduled" />)
    expect(container).toHaveTextContent(formatDateTimeFR(AT), { normalizeWhitespace: false })
    expect(screen.queryByText(APPOINTMENT_STATUS_LABELS.scheduled)).not.toBeInTheDocument()
  })

  test.each(['completed', 'no_show', 'cancelled'] as const)('%s : statut écrit', (status) => {
    render(<AppointmentDate scheduledAt={AT} status={status} />)
    expect(screen.getByText(APPOINTMENT_STATUS_LABELS[status])).toBeInTheDocument()
    expect(screen.getByText(formatDateTimeFR(AT)).tagName).toBe(
      status === 'cancelled' ? 'S' : 'SPAN'
    )
  })

  test('sans date : rien', () => {
    const { container } = render(<AppointmentDate status="cancelled" />)
    expect(container).toBeEmptyDOMElement()
  })
})
