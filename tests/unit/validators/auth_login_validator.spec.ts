import { test } from '@japa/runner'
import { loginValidator } from '#validators/auth/auth_login_validator'

test.group('loginValidator', () => {
  test('accepts valid payload', async ({ assert }) => {
    const payload = {
      email: 'user@example.com',
      password: 'secret123',
    }

    const result = await loginValidator.validate(payload)
    assert.equal(result.email, payload.email)
    assert.equal(result.password, payload.password)
  })

  test('accepte un ancien mot de passe plus court que la règle actuelle (#227)', async ({
    assert,
  }) => {
    for (const password of ['abcdef', 'abcdefg']) {
      const result = await loginValidator.validate({ email: 'user@example.com', password })
      assert.equal(result.password, password)
    }
  })

  test('mot de passe vide refusé', async ({ assert }) => {
    const [error] = await loginValidator.tryValidate({ email: 'user@example.com', password: ' ' })
    assert.equal(error!.messages[0].field, 'password')
  })

  test('rejects invalid email', async ({ assert }) => {
    const payload = {
      email: 'not-an-email',
      password: 'secret123',
    }

    try {
      await loginValidator.validate(payload)
      assert.fail('Expected validation to fail')
    } catch (error: any) {
      assert.exists(error.messages)
    }
  })
})
