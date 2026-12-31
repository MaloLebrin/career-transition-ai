import { setActivity } from '#tests/support/inactivity'
import { CandidateArchivedError } from '#exceptions/auth_errors'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { OnboardingTokenFactory } from '#database/factories/onboarding_token_factory'
import { EmailChangeConflictError } from '#exceptions/email_verification_errors'
import Employee from '#models/employee'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import User from '#models/user'
import { OnboardingTokensService } from '#services/onboarding_tokens_service'
import { createAdvisor, createB2cCandidate, createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import hash from '@adonisjs/core/services/hash'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const service = new OnboardingTokensService()

test.group('OnboardingTokensService.findForOnboarding', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('retrouve le jeton et son utilisateur depuis le secret du lien', async ({ assert }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })

    const found = await service.findForOnboarding(token.plainToken!)

    assert.equal(found?.id, token.id)
    assert.equal(found?.user.id, user.id)
  })

  /** Régression #65 : la valeur stockée ne sert plus de lien (fuite de base). */
  test('l’empreinte stockée ne retrouve rien, un secret inconnu non plus', async ({ assert }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const row = await OnboardingToken.findOrFail(token.id)

    assert.notEqual(row.token, token.plainToken)
    assert.isNull(await service.findForOnboarding(row.token))
    assert.isNull(await service.findForOnboarding('inconnu'))
    assert.isNull(await service.findForOnboarding(''))
  })
})

test.group('OnboardingTokensService.consume', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('enregistre le mot de passe, termine l’onboarding et consomme le jeton', async ({
    assert,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const record = (await service.findForOnboarding(token.plainToken!))!

    const returned = await service.consume(record, 'nouveau-mot-de-passe')

    assert.equal(returned.id, user.id)
    const fresh = await User.findOrFail(user.id)
    assert.isNotNull(fresh.onboardingCompletedAt)
    // Le lien prouve l'accès à la boîte mail : l'adresse est vérifiée (#98).
    assert.isNotNull(fresh.emailVerifiedAt)
    assert.isTrue(await hash.verify(fresh.password, 'nouveau-mot-de-passe'))
    await token.refresh()
    assert.isNotNull(token.usedAt)
    assert.isFalse(token.isValid())
  })

  test('activer son compte compte comme activité (#195)', async ({ assert }) => {
    const { user } = await createCandidate({ onboarded: false })
    await setActivity(user, {
      lastActivityAt: DateTime.now().minus({ years: 2 }),
      inactivityWarnedAt: DateTime.now(),
    })
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })

    await service.consume(
      (await service.findForOnboarding(token.plainToken!))!,
      'nouveau-mot-de-passe'
    )

    await user.refresh()
    assert.isTrue(user.lastActivityAt > DateTime.now().minus({ minutes: 1 }))
    assert.isNull(user.inactivityWarnedAt)
  })

  test('candidat archivé : refusé, lien et compte inchangés (#213)', async ({ assert }) => {
    const { user, employee } = await createCandidate({ onboarded: false })
    await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const record = (await service.findForOnboarding(token.plainToken!))!

    await assert.rejects(
      () => service.consume(record, 'nouveau-mot-de-passe'),
      CandidateArchivedError
    )

    await token.refresh()
    assert.isTrue(token.isValid())
    const unchanged = await User.findOrFail(user.id)
    assert.equal(unchanged.password, user.password)
  })

  test('ne remplace pas une date de vérification déjà posée', async ({ assert }) => {
    const { user } = await createCandidate({ onboarded: false })
    const verifiedAt = DateTime.now().minus({ days: 2 }).startOf('second')
    user.emailVerifiedAt = verifiedAt
    await user.save()
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const record = (await service.findForOnboarding(token.plainToken!))!

    await service.consume(record, 'nouveau-mot-de-passe')

    const fresh = await User.findOrFail(user.id)
    assert.equal(fresh.emailVerifiedAt?.toISO(), verifiedAt.toISO())
  })
})

test.group('OnboardingTokensService — un usage par jeton', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('chaque lecture n’accepte que les usages prévus', async ({ assert }) => {
    const { user } = await createCandidate()
    const activation = await OnboardingTokenFactory.merge({ userId: user.id }).create()
    const verification = await OnboardingTokenFactory.merge({ userId: user.id })
      .apply('emailVerification')
      .create()
    const change = await OnboardingTokenFactory.merge({ userId: user.id })
      .apply('emailChange')
      .create()

    const onboarding = await service.findForOnboarding(activation.plainToken!)
    assert.equal(onboarding?.id, activation.id)
    assert.isNull(await service.findForOnboarding(verification.plainToken!))
    assert.isNull(await service.findForOnboarding(change.plainToken!))

    assert.isNull(await service.findForEmailVerification(activation.plainToken!))
    const verified = await service.findForEmailVerification(verification.plainToken!)
    assert.equal(verified?.id, verification.id)
    const changed = await service.findForEmailVerification(change.plainToken!)
    assert.equal(changed?.id, change.id)
  })

  test('consume invalide les invitations et le changement d’e-mail du compte, rien d’autre', async ({
    assert,
  }) => {
    const { user } = await createCandidate()
    const { user: stranger } = await createCandidate()
    const used = await OnboardingTokenFactory.merge({ userId: user.id }).create()
    const invitation = await OnboardingTokenFactory.merge({ userId: user.id }).create()
    const verification = await OnboardingTokenFactory.merge({ userId: user.id })
      .apply('emailVerification')
      .create()
    const change = await OnboardingTokenFactory.merge({ userId: user.id })
      .apply('emailChange')
      .create()
    const foreign = await OnboardingTokenFactory.merge({ userId: stranger.id }).create()
    const foreignChange = await OnboardingTokenFactory.merge({ userId: stranger.id })
      .apply('emailChange')
      .create()

    const record = (await service.findForOnboarding(used.plainToken!))!
    await service.consume(record, 'nouveau-mot-de-passe')

    const active = await OnboardingToken.query()
      .whereIn('userId', [user.id, stranger.id])
      .whereNull('usedAt')
    assert.sameMembers(
      active.map((token) => token.id),
      [verification.id, foreign.id, foreignChange.id]
    )
    await Promise.all([invitation.refresh(), change.refresh()])
    assert.isNotNull(invitation.usedAt)
    assert.isNotNull(change.usedAt)
  })

  test('cancelEmailChanges n’annule que la demande de changement d’e-mail du compte', async ({
    assert,
  }) => {
    const { user } = await createCandidate()
    const { user: stranger } = await createCandidate()
    const invitation = await OnboardingTokenFactory.merge({ userId: user.id }).create()
    const verification = await OnboardingTokenFactory.merge({ userId: user.id })
      .apply('emailVerification')
      .create()
    await OnboardingTokenFactory.merge({ userId: user.id }).apply('emailChange').create()
    const foreignChange = await OnboardingTokenFactory.merge({ userId: stranger.id })
      .apply('emailChange')
      .create()

    await service.cancelEmailChanges(user.id)

    const active = await OnboardingToken.query()
      .whereIn('userId', [user.id, stranger.id])
      .whereNull('usedAt')
    assert.sameMembers(
      active.map((token) => token.id),
      [invitation.id, verification.id, foreignChange.id]
    )
  })
})

test.group('OnboardingTokensService.consumeForEmailVerification (#98)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('pose emailVerifiedAt et consomme le jeton sans toucher au mot de passe ni à l’onboarding', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate({ onboarded: false })
    const before = await User.findOrFail(user.id)
    const passwordBefore = before.password
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION,
    })
    const record = (await service.findForEmailVerification(token.plainToken!))!

    const returned = await service.consumeForEmailVerification(record)

    assert.equal(returned.id, user.id)
    const fresh = await User.findOrFail(user.id)
    assert.isNotNull(fresh.emailVerifiedAt)
    assert.equal(fresh.password, passwordBefore)
    assert.equal(
      fresh.onboardingCompletedAt?.toISO() ?? null,
      user.onboardingCompletedAt?.toISO() ?? null
    )
    await token.refresh()
    assert.isNotNull(token.usedAt)
    assert.isFalse(token.isValid())
  })

  test('adresse déjà vérifiée : garde la première date, consomme quand même le jeton', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate({ emailVerified: true })
    const before = await User.findOrFail(user.id)
    const verifiedAt = before.emailVerifiedAt!
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION,
    })
    const record = (await service.findForEmailVerification(token.plainToken!))!

    await service.consumeForEmailVerification(record)

    const fresh = await User.findOrFail(user.id)
    assert.equal(fresh.emailVerifiedAt?.toISO(), verifiedAt.toISO())
    await token.refresh()
    assert.isNotNull(token.usedAt)
  })
})

/**
 * Changement d'e-mail (#143) : le lien part vers une adresse qui n'est pas
 * encore celle du compte, il ne doit jamais permettre d'en choisir le mot de passe.
 */
test.group('OnboardingTokensService — liens de changement d’e-mail (#143)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('findForOnboarding ignore un lien de changement d’e-mail, garde un lien d’onboarding', async ({
    assert,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    const onboarding = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const change = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE,
      newEmail: 'autre@example.com',
    })

    const found = await service.findForOnboarding(onboarding.plainToken!)
    assert.equal(found?.id, onboarding.id)
    assert.isNull(await service.findForOnboarding(change.plainToken!))
    assert.isNull(await service.findForOnboarding('inconnu'))
    const forEmail = await service.findForEmailVerification(change.plainToken!)
    assert.equal(forEmail?.id, change.id)
  })

  test('consumeForEmailVerification applique la nouvelle adresse au compte et à la fiche', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE,
      newEmail: 'neuve@example.com',
    })
    const record = (await service.findForEmailVerification(token.plainToken!))!

    await service.consumeForEmailVerification(record)

    const fresh = await User.findOrFail(user.id)
    assert.equal(fresh.email, 'neuve@example.com')
    assert.isNotNull(fresh.emailVerifiedAt)
    const card = await Employee.findOrFail(employee.id)
    assert.equal(card.email, 'neuve@example.com')
    await token.refresh()
    assert.isNotNull(token.usedAt)
  })

  test('adresse prise par un autre compte : refus, rien n’est consommé', async ({ assert }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor()
    const token = await OnboardingToken.createForUser(advisor.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE,
      newEmail: other.email.toUpperCase(),
    })
    const record = (await service.findForEmailVerification(token.plainToken!))!

    await assert.rejects(
      () => service.consumeForEmailVerification(record),
      EmailChangeConflictError
    )

    await token.refresh()
    assert.isNull(token.usedAt)
    const unchanged = await User.findOrFail(advisor.id)
    assert.notEqual(unchanged.email, other.email)
  })
})
