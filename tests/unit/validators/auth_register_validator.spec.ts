import { test } from '@japa/runner'
import { registerValidator } from '#validators/auth/auth_register_validator'

test.group('registerValidator', () => {
  test('accepts valid payload', async ({ assert }) => {
    const payload = {
      email: 'user@example.com',
      password: 'secret123',
      name: 'Test User',
      organizationName: 'Test Org',
      role: 'advisor',
      acceptTerms: 'on',
    } as const

    const result = await registerValidator.validate(payload)
    assert.equal(result.email, payload.email)
    assert.equal(result.password, payload.password)
    assert.equal(result.name, payload.name)
    assert.equal(result.role, payload.role)
  })

  test('rejects missing password', async ({ assert }) => {
    try {
      // @ts-ignore Intentionally passing an invalid payload to test validation errors
      await registerValidator.validate({
        email: 'user@example.com',
        name: 'Test User',
        role: 'advisor',
      })
      assert.fail('Expected validation to fail')
    } catch (error: any) {
      assert.exists(error.messages)
    }
  })

  test('messages en français, champ par champ (#226)', async ({ assert }) => {
    const [error] = await registerValidator.tryValidate({
      email: 'pas-une-adresse',
      password: 'abc',
      name: '',
      role: 'advisor',
    } as never)
    const messages = Object.fromEntries(
      error!.messages.map(({ field, message }: { field: string; message: string }) => [
        field,
        message,
      ])
    )

    assert.deepInclude(messages, {
      email: 'Cette adresse e-mail n’est pas valide.',
      password: 'Le mot de passe doit contenir au moins 8 caractères.',
      organizationName: 'Indiquez le nom de votre organisation.',
      acceptTerms: 'Acceptez les conditions d’utilisation pour créer votre compte.',
    })
  })
})
