import { test } from '@japa/runner'
import { isForeignKeyViolation, PG_FOREIGN_KEY_VIOLATION } from '#utils/foreign_key_violation'

test.group('isForeignKeyViolation (#181)', () => {
  test('reconnaît le code 23503, avec ou sans contrainte précise', ({ assert }) => {
    const error = Object.assign(new Error('fk'), {
      code: PG_FOREIGN_KEY_VIOLATION,
      constraint: 'users_organization_id_foreign',
    })

    assert.isTrue(isForeignKeyViolation(error))
    assert.isTrue(isForeignKeyViolation(error, 'users_organization_id_foreign'))
    assert.isFalse(isForeignKeyViolation(error, 'employees_organization_id_foreign'))
  })

  test('ignore les autres erreurs', ({ assert }) => {
    assert.isFalse(isForeignKeyViolation(Object.assign(new Error('u'), { code: '23505' })))
    assert.isFalse(isForeignKeyViolation(new Error('x')))
    assert.isFalse(isForeignKeyViolation(null))
    assert.isFalse(isForeignKeyViolation('23503'))
  })
})
