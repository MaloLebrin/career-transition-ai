import { startOfAppMonth } from '#utils/app_month'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('startOfAppMonth (#220)', () => {
  const start = (now: string, zone = 'utc') =>
    startOfAppMonth(DateTime.fromISO(now, { zone })).toISOString()

  test('mois civil à l’heure de Paris, en hiver comme en été', ({ assert }) => {
    assert.equal(start('2026-12-15T10:00:00Z'), '2026-11-30T23:00:00.000Z')
    assert.equal(start('2026-07-15T10:00:00Z'), '2026-06-30T22:00:00.000Z')
  })

  test('à la limite du mois, Paris décide, pas le fuseau de la date', ({ assert }) => {
    assert.equal(start('2026-11-30T22:59:59Z'), '2026-10-31T23:00:00.000Z')
    assert.equal(start('2026-11-30T23:00:00Z'), '2026-11-30T23:00:00.000Z')
    assert.equal(start('2026-11-30T23:00:00Z', 'America/New_York'), '2026-11-30T23:00:00.000Z')
  })
})
