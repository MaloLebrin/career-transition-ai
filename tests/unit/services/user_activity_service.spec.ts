import User from '#models/user'
import { freshActivity, UserActivityService } from '#services/user_activity_service'
import { createB2cCandidate } from '#tests/support/actors'
import { captureErrors, setActivity } from '#tests/support/inactivity'
import { countQueries } from '#tests/utils/query_counter'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const service = new UserActivityService()

test.group('UserActivityService (#195)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function candidateActiveSince(hours: number) {
    const { user } = await createB2cCandidate()
    await setActivity(user, {
      lastActivityAt: DateTime.now().minus({ hours }),
      inactivityWarnedAt: DateTime.now().minus({ hours: 1 }),
    })
    return User.findOrFail(user.id)
  }

  test('recordLogin met à jour l’activité et efface l’avertissement, sans toucher updated_at', async ({
    assert,
  }) => {
    const user = await candidateActiveSince(1)
    const updatedAt = user.updatedAt?.toMillis()

    await service.recordLogin(user)

    await user.refresh()
    assert.isBelow(Math.abs(user.lastActivityAt.diffNow('seconds').seconds), 5)
    assert.isNull(user.inactivityWarnedAt)
    assert.equal(user.updatedAt?.toMillis(), updatedAt)
  })

  test('recordVisit : aucune requête avant 24 h, une seule ensuite', async ({ assert }) => {
    const recent = await candidateActiveSince(23)
    const stale = await candidateActiveSince(25)

    assert.equal(await countQueries(() => service.recordVisit(recent)), 0)
    assert.equal(await countQueries(() => service.recordVisit(stale)), 1)

    await recent.refresh()
    await stale.refresh()
    assert.isNotNull(recent.inactivityWarnedAt)
    assert.isNull(stale.inactivityWarnedAt)
    assert.isBelow(Math.abs(stale.lastActivityAt.diffNow('seconds').seconds), 5)
  })

  test('une écriture en échec est signalée sans interrompre la page', async ({ assert }) => {
    const errors = captureErrors()
    const user = new User()
    user.merge({ id: Number.MAX_SAFE_INTEGER, lastActivityAt: DateTime.now().minus({ days: 2 }) })
    // Id hors des bornes de la colonne : PostgreSQL refuse la requête.
    await service.recordVisit(user)
    errors.restore()
    assert.lengthOf(errors.reports, 1)
  })

  test('freshActivity annule l’avertissement', ({ assert }) => {
    const now = DateTime.now()
    assert.deepEqual(freshActivity(now), { lastActivityAt: now, inactivityWarnedAt: null })
  })
})
