import { describe, expect, test } from 'vitest'
import {
  APPOINTMENT_DEFAULT_DURATION_MINUTES,
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENTS_STATUSES,
  appointmentStatusValues,
  type AppointmentStatus,
} from '#shared/constants/appointment'
import { expectConsistentEnum } from './enum_contract.js'

describe('shared/constants/appointment', () => {
  test('enum cohérent et figé (CHECK support_appointments.status)', () => {
    expectConsistentEnum(APPOINTMENTS_STATUSES, appointmentStatusValues, [
      'scheduled',
      'completed',
      'cancelled',
      'no_show',
    ])
  })

  test('distingue les statuts terminaux du statut planifié', () => {
    const terminal: AppointmentStatus[] = [
      APPOINTMENTS_STATUSES.COMPLETED,
      APPOINTMENTS_STATUSES.CANCELLED,
      APPOINTMENTS_STATUSES.NO_SHOW,
    ]
    expect(terminal).not.toContain(APPOINTMENTS_STATUSES.SCHEDULED)
    expect(new Set([...terminal, APPOINTMENTS_STATUSES.SCHEDULED])).toEqual(
      new Set(appointmentStatusValues)
    )
  })

  test('un libellé par statut, « RDV » toujours présent (#237)', () => {
    expect(Object.keys(APPOINTMENT_STATUS_LABELS)).toEqual(appointmentStatusValues)
    expect(Object.values(APPOINTMENT_STATUS_LABELS).every((label) => label.includes('RDV'))).toBe(
      true
    )
    expect(APPOINTMENT_DEFAULT_DURATION_MINUTES).toBe(60)
  })
})
