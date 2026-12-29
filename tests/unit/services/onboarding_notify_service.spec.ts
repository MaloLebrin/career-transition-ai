import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import User from '#models/user'
import Organization from '#models/organization'
import hash from '@adonisjs/core/services/hash'
import { sendOnboardingEmail } from '#services/onboarding_notify_service'

test.group('sendOnboardingEmail', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('sends via MailService (should not throw)', async ({ assert }) => {
    const org = await Organization.create({
      name: 'Mail Org',
      slug: `mail-org-${Date.now()}`,
      logoUrl: null,
    })

    const user = await User.create({
      organizationId: org.id,
      email: `mail-${Date.now()}@example.com`,
      name: 'Mail User',
      password: await hash.make('secret123'),
      role: 'employee',
    })

    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })

    await sendOnboardingEmail(user, token)
    assert.isTrue(true)
  })
})
