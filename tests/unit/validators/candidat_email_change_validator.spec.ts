import { candidatEmailChangeValidator } from '#validators/profile/candidat_email_change_validator'
import { test } from '@japa/runner'

const VALID = { email: 'camille@example.com', current_password: 'actuel' }

test.group('candidatEmailChangeValidator', () => {
  test('accepte une adresse et le mot de passe actuel, sans les espaces autour', async ({
    assert,
  }) => {
    const result = await candidatEmailChangeValidator.validate({
      email: ' camille@example.com ',
      current_password: ' actuel ',
    })
    assert.deepEqual(result, VALID)
  })

  test('refuse une adresse absente, invalide ou trop longue, un mot de passe absent ou vide', async ({
    assert,
  }) => {
    const payloads = [
      { current_password: 'actuel' },
      { ...VALID, email: 'pas-un-email' },
      { ...VALID, email: `${'a'.repeat(250)}@example.com` },
      { email: VALID.email },
      { ...VALID, current_password: null },
      { ...VALID, current_password: ' ' },
      { ...VALID, current_password: 'a'.repeat(256) },
    ]
    const results = await Promise.allSettled(
      payloads.map((payload) => candidatEmailChangeValidator.validate(payload))
    )
    assert.deepEqual(
      results.map((result) => result.status),
      payloads.map(() => 'rejected')
    )
  })
})
