import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { hasAppointmentStarted, nextAppointmentStatuses } from '#shared/helpers/appointment'
import { describe, expect, test } from 'vitest'

const { SCHEDULED, COMPLETED, CANCELLED, NO_SHOW } = APPOINTMENTS_STATUSES
const AT = '2027-01-15T09:00:00.000Z'
const before = new Date('2027-01-15T08:59:59Z')
const after = new Date('2027-01-15T09:00:00Z')

describe('shared/helpers/appointment (#237)', () => {
  test('hasAppointmentStarted : à l’heure dite, jamais sans date', () => {
    expect(hasAppointmentStarted(AT, before)).toBe(false)
    expect(hasAppointmentStarted(AT, after)).toBe(true)
    expect(hasAppointmentStarted(null, after)).toBe(false)
  })

  test('à venir : seulement annuler ; passé : terminé, absent ou annulé', () => {
    const planned = { status: SCHEDULED, scheduledAt: AT }
    expect(nextAppointmentStatuses(planned, before)).toEqual([CANCELLED])
    expect(nextAppointmentStatuses(planned, after)).toEqual([COMPLETED, NO_SHOW, CANCELLED])
  })

  test.each([COMPLETED, CANCELLED, NO_SHOW])('%s : seul le retour à « planifié »', (status) => {
    expect(nextAppointmentStatuses({ status, scheduledAt: AT }, after)).toEqual([SCHEDULED])
  })

  test('étape sans date : aucun statut', () => {
    expect(nextAppointmentStatuses({ status: SCHEDULED, scheduledAt: null }, after)).toEqual([])
  })
})
