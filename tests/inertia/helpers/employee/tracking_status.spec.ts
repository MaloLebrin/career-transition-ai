import { describe, expect, test } from 'vitest'
import { EMPLOYEE_TRACKING_STATUSES, EMPLOYEES_STATUS } from '#shared/constants/employee'
import {
  canChangeTrackingStatus,
  isTrackingStatus,
  restoredStatus,
} from '#shared/helpers/employee/tracking_status'

describe('shared/helpers/employee/tracking_status (#228)', () => {
  test('le statut se change après l’onboarding, hors archives', () => {
    const changeable = Object.values(EMPLOYEES_STATUS).filter((status) =>
      canChangeTrackingStatus({ status, onboarded: true })
    )
    expect(changeable.toSorted()).toEqual([...EMPLOYEE_TRACKING_STATUSES].toSorted())
    expect(canChangeTrackingStatus({ status: EMPLOYEES_STATUS.ACTIVE, onboarded: false })).toBe(
      false
    )
    expect(isTrackingStatus(EMPLOYEES_STATUS.ARCHIVED)).toBe(false)
  })

  test('statut rendu : celui d’avant, `active` s’il est inconnu, `onboarding` sans activation', () => {
    const { ACTIVE, COMPLETED, ONBOARDING } = EMPLOYEES_STATUS
    expect(restoredStatus({ onboarded: true, statusBeforeArchive: COMPLETED })).toBe(COMPLETED)
    expect(restoredStatus({ onboarded: true, statusBeforeArchive: null })).toBe(ACTIVE)
    expect(restoredStatus({ onboarded: false, statusBeforeArchive: COMPLETED })).toBe(ONBOARDING)
  })
})
