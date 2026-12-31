import Employee from '#models/employee'
import User from '#models/user'
import { UserActivityService } from '#services/user_activity_service'
import { createB2cCandidate } from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { captureErrors, fakeInactiveAccounts, setActivity } from '#tests/support/inactivity'
import { truncateDb } from '#tests/utils/db'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { setTimeout as wait } from 'node:timers/promises'

/** Suite `functional` : chaque appel prend sa propre connexion. */
test.group('Concurrence — effacement des comptes inactifs (#195)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  async function erasableCandidate() {
    const actor = await createB2cCandidate()
    await setActivity(actor.user, {
      lastActivityAt: DateTime.now().minus({ years: 4 }),
      inactivityWarnedAt: DateTime.now().minus({ days: 40 }),
    })
    return actor
  }

  /** Attend qu'une requête soit bloquée par un verrou : le balayage est arrivé au contrôle final. */
  async function untilBlocked() {
    for (let attempt = 0; attempt < 200; attempt++) {
      const { rows } = await db.rawQuery(
        "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
      )
      if (rows[0].n > 0) return
      await wait(25)
    }
    throw new Error('Aucune requête en attente de verrou')
  }

  test('connexion en cours au moment d’effacer : le compte est gardé', async ({ assert }) => {
    const { user, employee } = await erasableCandidate()
    const login = await db.transaction()
    await User.query({ client: login })
      .where('id', user.id)
      .update({ lastActivityAt: DateTime.now().toSQL(), inactivityWarnedAt: null })

    const sweeping = fakeInactiveAccounts().service.sweep()
    await untilBlocked()
    await login.commit()

    const result = await sweeping
    assert.equal(result.erased, 0)
    assert.equal(result.skipped, 1)
    assert.isNotNull(await User.find(user.id))
    assert.isNotNull(await Employee.find(employee.id))
  })

  test('deux passages simultanés : un seul effacement, un seul e-mail, aucune erreur', async ({
    assert,
  }) => {
    const { user } = await erasableCandidate()
    const { user: toWarn } = await createB2cCandidate()
    await setActivity(toWarn, { lastActivityAt: DateTime.now().minus({ years: 4 }) })
    const errors = captureErrors()
    const { service, sent } = fakeInactiveAccounts()

    const results = await Promise.all([service.sweep(), service.sweep()])
    errors.restore()

    assert.equal(results[0].erased + results[1].erased, 1)
    assert.equal(results[0].eraseFailed + results[1].eraseFailed, 0)
    assert.lengthOf(sent, 1)
    assert.lengthOf(errors.reports, 0)
    assert.isNull(await User.find(user.id))
  })

  test('une connexion arrivée après l’effacement ne lève pas', async ({ assert }) => {
    const { user } = await erasableCandidate()
    await fakeInactiveAccounts().service.sweep()
    const errors = captureErrors()

    await new UserActivityService().recordLogin(user)
    errors.restore()

    assert.lengthOf(errors.reports, 0)
    assert.isNull(await User.find(user.id))
  })
})
