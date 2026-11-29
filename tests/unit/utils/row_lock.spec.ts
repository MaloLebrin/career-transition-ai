import Organization from '#models/organization'
import { forNoKeyUpdate } from '#utils/row_lock'
import { test } from '@japa/runner'

test.group('forNoKeyUpdate (#173)', () => {
  test('ajoute FOR NO KEY UPDATE à la requête et la rend chaînable', ({ assert }) => {
    const query = forNoKeyUpdate(Organization.query().where('id', 1))
    const sql = query.toQuery().toLowerCase()
    assert.include(sql, 'for no key update')
    assert.notInclude(sql.replace('for no key update', ''), 'for update')
  })
})
