import { describe, expect, test } from 'vitest'
import {
  ACTIVITY_REFRESH_HOURS,
  CONTACT_REQUEST_RETENTION_YEARS,
  INACTIVE_ACCOUNT_RETENTION_YEARS,
  INACTIVITY_WARNING_NOTICE_DAYS,
  INACTIVITY_WARNING_RETRY_HOURS,
  INACTIVITY_WARNING_VALIDITY_DAYS,
  NOTIFICATION_RETENTION_YEARS,
  RETENTION_SWEEP,
} from '#shared/constants/retention'

/** Ces valeurs commandent des effacements définitifs : les changer doit être un choix visible. */
describe('shared/constants/retention (#195)', () => {
  test('durées décidées et publiées', () => {
    expect(INACTIVE_ACCOUNT_RETENTION_YEARS).toBe(3)
    expect(INACTIVITY_WARNING_NOTICE_DAYS).toBe(30)
    expect(NOTIFICATION_RETENTION_YEARS).toBe(1)
    expect(CONTACT_REQUEST_RETENTION_YEARS).toBe(3)
    expect(ACTIVITY_REFRESH_HOURS).toBe(24)
  })

  test('un avertissement reste valable bien après le préavis', () => {
    expect(INACTIVITY_WARNING_VALIDITY_DAYS).toBeGreaterThan(INACTIVITY_WARNING_NOTICE_DAYS)
  })

  test('un nouvel essai d’envoi est possible chaque nuit', () => {
    expect(INACTIVITY_WARNING_RETRY_HOURS).toBeLessThan(24)
  })

  test('passages bornés', () => {
    for (const limit of Object.values(RETENTION_SWEEP)) {
      expect(Number.isInteger(limit) && limit > 0).toBe(true)
    }
  })
})
