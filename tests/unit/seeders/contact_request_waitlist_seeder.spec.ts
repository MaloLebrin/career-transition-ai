import ContactRequestWaitlistSeeder, {
  DEMO_WAITLIST_EMAIL,
} from '#database/seeders/contact_request_waitlist_seeder'
import ContactRequest from '#models/contact_request'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

test.group('ContactRequestWaitlistSeeder (#227)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('une inscription de démo, sans doublon au second passage', async ({ assert }) => {
    await new ContactRequestWaitlistSeeder(db.connection()).run()
    await new ContactRequestWaitlistSeeder(db.connection()).run()

    const rows = await ContactRequest.query().where('email', DEMO_WAITLIST_EMAIL)
    assert.lengthOf(rows, 1)
    assert.equal(rows[0].type, 'waitlist')
    assert.isNull(rows[0].message)
  })
})
