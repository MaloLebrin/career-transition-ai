import {
  WAITLIST_ROLLBACK_MESSAGE,
  convertWaitlistToContact,
} from '#database/migrations/1791000001910_add_waitlist_to_contact_requests'
import { ContactRequestFactory } from '#database/factories/contact_request_factory'
import { CONTACT_REQUEST_TYPES } from '#shared/constants/contact_request'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

test.group('contact_requests — liste d’attente (#227)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('la contrainte CHECK autorise exactement les types de l’enum', async ({ assert }) => {
    const [row] = await db
      .from('pg_constraint')
      .where('conname', 'contact_requests_type_check')
      .select(db.raw('pg_get_constraintdef(oid) as condef'))

    const allowed = [...String(row.condef).matchAll(/'([^']+)'/g)].map((match) => match[1])
    assert.sameMembers(allowed, Object.values(CONTACT_REQUEST_TYPES))
  })

  test('nom et message restent obligatoires hors liste d’attente', async ({ assert }) => {
    await ContactRequestFactory.apply('waitlist').create()

    const trx = await db.transaction()
    try {
      await assert.rejects(
        () =>
          ContactRequestFactory.client(trx)
            .merge({ type: CONTACT_REQUEST_TYPES.CONTACT, message: null })
            .create(),
        /contact_requests_content_check/
      )
    } finally {
      await trx.rollback()
    }
  })

  test('down : l’adresse est conservée, l’inscription redevient un contact', async ({ assert }) => {
    const waitlist = await ContactRequestFactory.apply('waitlist').create()
    const demo = await ContactRequestFactory.merge({ type: CONTACT_REQUEST_TYPES.DEMO }).create()

    await convertWaitlistToContact(db.connection())

    await waitlist.refresh()
    assert.equal(waitlist.type, CONTACT_REQUEST_TYPES.CONTACT)
    assert.equal(waitlist.name, waitlist.email)
    assert.equal(waitlist.message, WAITLIST_ROLLBACK_MESSAGE)
    const { name, message } = demo
    await demo.refresh()
    assert.deepEqual([demo.type, demo.name, demo.message], ['demo', name, message])
  })
})
