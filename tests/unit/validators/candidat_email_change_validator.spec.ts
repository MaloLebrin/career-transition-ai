import { candidatEmailChangeValidator } from '#validators/profile/candidat_email_change_validator'
import { test } from '@japa/runner'

test.group('candidatEmailChangeValidator', () => {
  test('accepte une adresse et retire les espaces autour', async ({ assert }) => {
    const result = await candidatEmailChangeValidator.validate({ email: ' camille@example.com ' })
    assert.deepEqual(result, { email: 'camille@example.com' })
  })

  test('refuse une adresse absente, invalide ou trop longue', async ({ assert }) => {
    const payloads = [{}, { email: 'pas-un-email' }, { email: `${'a'.repeat(250)}@example.com` }]
    const results = await Promise.allSettled(
      payloads.map((payload) => candidatEmailChangeValidator.validate(payload))
    )
    assert.deepEqual(
      results.map((result) => result.status),
      ['rejected', 'rejected', 'rejected']
    )
  })
})
