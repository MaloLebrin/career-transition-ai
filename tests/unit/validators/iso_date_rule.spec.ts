import { test } from '@japa/runner'
import vine from '@vinejs/vine'
import { INVALID_ISO_DATE_MESSAGE, isoDateString } from '#validators/iso_date_rule'

const validator = vine.create(vine.object({ at: isoDateString().optional() }))

test.group('isoDateString (#181)', () => {
  test('accepte les formats ISO 8601 du formulaire de rendez-vous', async ({ assert }) => {
    for (const at of ['2026-10-01', '2026-10-01T10:00', '2026-10-01T10:00:00.000Z']) {
      assert.deepEqual(await validator.validate({ at }), { at })
    }
  })

  test('refuse une date illisible ou inexistante avec un message en français', async ({
    assert,
  }) => {
    for (const at of ['demain', '2026-02-30', '01/10/2026']) {
      try {
        await validator.validate({ at })
        assert.fail(`${at} aurait dû être refusée`)
      } catch (error: any) {
        assert.equal(error.messages[0].message, INVALID_ISO_DATE_MESSAGE)
        assert.equal(error.messages[0].rule, 'isoDate')
      }
    }
  })
})
