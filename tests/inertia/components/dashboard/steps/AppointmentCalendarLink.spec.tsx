import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { AppointmentCalendarLink } from '~/components/dashboard/steps/AppointmentCalendarLink'

const props = { stepHref: '/dashboard/candidat/steps/7', name: 'RDV 2' }

describe('AppointmentCalendarLink (#237)', () => {
  test('à venir : téléchargement natif du fichier', () => {
    render(<AppointmentCalendarLink {...props} scheduledAt="2999-01-01T09:00:00.000Z" />)
    const link = screen.getByRole('link', { name: 'Ajouter à mon agenda : RDV 2' })
    expect(link).toHaveAttribute('href', '/dashboard/candidat/steps/7/calendar')
    expect(link).toHaveAttribute('download')
  })

  test('annulé : propose de mettre l’agenda à jour', () => {
    render(
      <AppointmentCalendarLink
        {...props}
        scheduledAt="2999-01-01T09:00:00.000Z"
        status="cancelled"
      />
    )
    expect(screen.getByRole('link')).toHaveTextContent('Mettre à jour mon agenda')
  })

  test('sans date ou déjà passé : rien', () => {
    const { container, rerender } = render(<AppointmentCalendarLink {...props} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<AppointmentCalendarLink {...props} scheduledAt="2020-01-01T09:00:00.000Z" />)
    expect(container).toBeEmptyDOMElement()
  })
})
