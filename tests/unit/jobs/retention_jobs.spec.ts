import { ContactRequestFactory } from '#database/factories/contact_request_factory'
import { NotificationFactory } from '#database/factories/notification_factory'
import PurgeExpiredContactRequestsJob from '#jobs/purge_expired_contact_requests_job'
import PurgeExpiredNotificationsJob from '#jobs/purge_expired_notifications_job'
import SweepInactiveAccountsJob from '#jobs/sweep_inactive_accounts_job'
import ContactRequest from '#models/contact_request'
import Notification from '#models/notification'
import User from '#models/user'
import { InactiveAccountsService } from '#services/inactive_accounts_service'
import { createB2cCandidate } from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { fakeInactiveAccounts, setActivity } from '#tests/support/inactivity'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('Jobs de rétention (#195)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('PurgeExpiredNotificationsJob supprime les notifications de plus d’un an', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const old = await NotificationFactory.merge({ userId: user.id }).create()
    const recent = await NotificationFactory.merge({ userId: user.id }).create()
    await Notification.query()
      .where('id', old.id)
      .update({ createdAt: DateTime.now().minus({ years: 1, days: 1 }).toSQL() })

    await PurgeExpiredNotificationsJob.dispatch({}).toQueue('default')
    await PurgeExpiredNotificationsJob.dispatch({}).toQueue('default')

    assert.isNull(await Notification.find(old.id))
    assert.isNotNull(await Notification.find(recent.id))
  })

  test('PurgeExpiredContactRequestsJob supprime les demandes de plus de trois ans', async ({
    assert,
  }) => {
    const old = await ContactRequestFactory.create()
    const recent = await ContactRequestFactory.create()
    await ContactRequest.query()
      .where('id', old.id)
      .update({ createdAt: DateTime.now().minus({ years: 3, days: 1 }).toSQL() })

    await PurgeExpiredContactRequestsJob.dispatch({}).toQueue('default')
    await PurgeExpiredContactRequestsJob.dispatch({}).toQueue('default')

    assert.isNull(await ContactRequest.find(old.id))
    assert.isNotNull(await ContactRequest.find(recent.id))
  })

  test('SweepInactiveAccountsJob efface les comptes avertis et avertit les suivants', async ({
    assert,
    cleanup,
  }) => {
    swapFakeCloudinary()
    const { service, sent } = fakeInactiveAccounts()
    app.container.swap(InactiveAccountsService, () => service)
    cleanup(() => {
      app.container.restore(InactiveAccountsService)
      restoreCloudinary()
    })
    const { user: toErase } = await createB2cCandidate()
    const { user: toWarn } = await createB2cCandidate()
    const lastActivityAt = DateTime.now().minus({ years: 4 })
    await setActivity(toErase, {
      lastActivityAt,
      inactivityWarnedAt: DateTime.now().minus({ days: 40 }),
    })
    await setActivity(toWarn, { lastActivityAt })

    await SweepInactiveAccountsJob.dispatch({}).toQueue('default')
    await SweepInactiveAccountsJob.dispatch({}).toQueue('default')

    assert.isNull(await User.find(toErase.id))
    assert.isNotNull(await User.find(toWarn.id))
    assert.lengthOf(sent, 1)
  })
})
