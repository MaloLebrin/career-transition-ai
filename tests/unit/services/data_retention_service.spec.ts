import { ContactRequestFactory } from '#database/factories/contact_request_factory'
import { NotificationFactory } from '#database/factories/notification_factory'
import ContactRequest from '#models/contact_request'
import Notification from '#models/notification'
import { DataRetentionService } from '#services/data_retention_service'
import { NOTIFICATION_STATUSES } from '#shared/constants/notifications'
import { createAdvisor } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const NOW = DateTime.fromISO('2030-03-10T04:00:00', { zone: 'Europe/Paris' })
const service = new DataRetentionService()

test.group('DataRetentionService.purgeNotifications (#195)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function notificationAt(userId: number, createdAt: DateTime, status?: 'read' | 'unread') {
    const notification = await NotificationFactory.merge({
      userId,
      ...(status && { status }),
    }).create()
    await Notification.query().where('id', notification.id).update({ createdAt: createdAt.toSQL() })
    return notification.id
  }

  test('borne d’un an exacte, lues ou non, tous comptes ; rejouable', async ({ assert }) => {
    const { id: userId } = await createAdvisor()
    const cutoff = NOW.minus({ years: 1 })
    await notificationAt(userId, cutoff.minus({ seconds: 1 }), NOTIFICATION_STATUSES.READ)
    await notificationAt(userId, cutoff.minus({ seconds: 1 }), NOTIFICATION_STATUSES.UNREAD)
    const kept = [await notificationAt(userId, cutoff), await notificationAt(userId, NOW)]

    assert.equal(await service.purgeNotifications(NOW), 2)
    assert.equal(await service.purgeNotifications(NOW), 0)

    const left = await Notification.query().orderBy('id')
    assert.deepEqual(
      left.map((notification) => notification.id),
      kept
    )
  })

  test('procède par lots jusqu’à épuisement', async ({ assert }) => {
    const { id: userId } = await createAdvisor()
    for (let index = 0; index < 5; index++) await notificationAt(userId, NOW.minus({ years: 2 }))

    assert.equal(await service.purgeNotifications(NOW, 2), 5)
  })

  test('un passage est borné, le reste part au suivant', async ({ assert }) => {
    const { id: userId } = await createAdvisor()
    for (let index = 0; index < 22; index++) await notificationAt(userId, NOW.minus({ years: 2 }))

    assert.equal(await service.purgeNotifications(NOW, 1), 20)
    assert.equal(await service.purgeNotifications(NOW, 1), 2)
  })
})

test.group('DataRetentionService.purgeContactRequests (#195)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const cutoff = NOW.minus({ years: 3 })

  async function requestAt(email: string, createdAt: DateTime, waitlist = false) {
    const factory = ContactRequestFactory.merge({ email })
    const request = await (waitlist ? factory.apply('waitlist') : factory).create()
    // `updated_at` récent : une demande classée par l'équipe hier n'est pas un contact.
    await ContactRequest.query()
      .where('id', request.id)
      .update({ createdAt: createdAt.toSQL(), updatedAt: NOW.minus({ days: 1 }).toSQL() })
    return request.id
  }

  const remaining = async () => {
    const requests = await ContactRequest.query().orderBy('id')
    return requests.map((request) => request.id)
  }

  test('borne de trois ans exacte, liste d’attente comprise ; rejouable', async ({ assert }) => {
    await requestAt('a@example.com', cutoff.minus({ seconds: 1 }))
    await requestAt('b@example.com', cutoff.minus({ years: 1 }), true)
    const kept = await requestAt('c@example.com', cutoff)

    assert.equal(await service.purgeContactRequests(NOW), 2)
    assert.equal(await service.purgeContactRequests(NOW), 0)
    assert.deepEqual(await remaining(), [kept])
  })

  test('un message plus récent de la même adresse garde tout l’échange, casse ignorée', async ({
    assert,
  }) => {
    const kept = [
      await requestAt('Client@Example.com', cutoff.minus({ years: 1 })),
      await requestAt('client@example.com', cutoff.plus({ days: 1 })),
    ]
    await requestAt('autre@example.com', cutoff.minus({ years: 1 }))

    assert.equal(await service.purgeContactRequests(NOW), 1)
    assert.deepEqual(await remaining(), kept)

    // Le dernier message échoit à son tour : l'échange part en entier.
    assert.equal(await service.purgeContactRequests(NOW.plus({ days: 2 })), 2)
  })

  test('procède par lots', async ({ assert }) => {
    for (let index = 0; index < 5; index++) {
      await requestAt(`p${index}@example.com`, cutoff.minus({ days: 1 }))
    }
    assert.equal(await service.purgeContactRequests(NOW, 2), 5)
  })
})
