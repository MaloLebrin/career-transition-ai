import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import {
  EmailAlreadyVerifiedError,
  EmailChangeConflictError,
  EmailChangeLinkNotSentError,
} from '#exceptions/email_verification_errors'
import { InvalidCurrentPasswordError } from '#exceptions/password_errors'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import User from '#models/user'
import { EmailVerificationService } from '#services/email_verification_service'
import {
  EMAIL_VERIFICATION_TOKEN_TTL_DAYS,
  type EmailVerificationMailService,
} from '#services/mail/email_verification_mail_service'
import { setErrorReporter, type ErrorContext } from '#services/error_tracking_service'
import type { PasswordMailService } from '#services/mail/password_mail_service'
import { OnboardingTokensService } from '#services/onboarding_tokens_service'
import { PasswordsService } from '#services/passwords_service'
import { createAdvisor, createB2cCandidate, createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/** Mot de passe des comptes de `UserFactory`. */
const PASSWORD = 'password'

const change = (email: string, currentPassword: string | undefined = PASSWORD) => ({
  email,
  currentPassword,
})

/** Double de `EmailVerificationMailService` : garde les envois, peut simuler une panne. */
function makeService(
  options: {
    failing?: boolean
    failingNotice?: boolean
    failingChangeLink?: boolean
    failingRequestNotice?: boolean
  } = {}
) {
  const links: Array<{ userId: number; plainToken?: string }> = []
  const changeLinks: Array<{ userId: number; to: string | null; plainToken?: string }> = []
  const notices: Array<{ userId: number; to: string; newEmail: string }> = []
  const requestNotices: Array<{ userId: number; to: string; newEmail: string }> = []
  const mails = {
    async sendEmailChangeRequestedNotice({ user, newEmail }: { user: User; newEmail: string }) {
      if (options.failingRequestNotice) throw new Error('provider down')
      requestNotices.push({ userId: user.id, to: user.email, newEmail })
    },
    async sendVerificationLink({ user, token }: { user: User; token: OnboardingToken }) {
      if (options.failing) throw new Error('provider down')
      links.push({ userId: user.id, plainToken: token.plainToken })
    },
    async sendEmailChangeLink({ user, token }: { user: User; token: OnboardingToken }) {
      if (options.failingChangeLink) throw new Error('provider down')
      changeLinks.push({ userId: user.id, to: token.newEmail, plainToken: token.plainToken })
    },
    async sendEmailChangedNotice({ user, previousEmail }: { user: User; previousEmail: string }) {
      if (options.failingNotice) throw new Error('provider down')
      notices.push({ userId: user.id, to: previousEmail, newEmail: user.email })
    },
  } as unknown as EmailVerificationMailService
  return {
    service: new EmailVerificationService(
      mails,
      new OnboardingTokensService(),
      new PasswordsService({} as PasswordMailService)
    ),
    links,
    changeLinks,
    notices,
    requestNotices,
  }
}

async function activeTokens(userId: number) {
  return OnboardingToken.query().where('userId', userId).whereNull('usedAt')
}

test.group('EmailVerificationService.sendLink', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('crée un jeton haché valable 7 jours et envoie son secret', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    const { service, links } = makeService()

    await service.sendLink(user)

    assert.lengthOf(links, 1)
    const [sent] = links
    assert.equal(sent.userId, user.id)
    const [row] = await activeTokens(user.id)
    assert.equal(row.token, OnboardingToken.hash(sent.plainToken!))
    assert.notEqual(row.token, sent.plainToken)
    const ttl = row.expiresAt.diff(DateTime.now(), 'days').days
    assert.closeTo(ttl, EMAIL_VERIFICATION_TOKEN_TTL_DAYS, 0.1)
  })

  test('un seul lien actif par compte : les précédents sont invalidés', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    const previous = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION,
    })
    const { service } = makeService()

    await service.sendLink(user)

    await previous.refresh()
    assert.isNotNull(previous.usedAt)
    assert.lengthOf(await activeTokens(user.id), 1)
  })

  test('une invitation en cours n’est pas invalidée', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    const invitation = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const { service } = makeService()

    await service.sendLink(user)

    await invitation.refresh()
    assert.isNull(invitation.usedAt)
  })

  test('un renvoi de vérification garde la demande de changement d’e-mail en cours', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const { service } = makeService()
    await service.requestEmailChange(user, change('nouvelle@example.com'))

    await service.sendLink(user)

    assert.equal(await service.pendingEmailFor(user), 'nouvelle@example.com')
    const active = await activeTokens(user.id)
    assert.sameMembers(
      active.map((t) => t.newEmail),
      [null, 'nouvelle@example.com']
    )
  })

  test('une panne du fournisseur remonte (le renvoi explicite doit l’afficher)', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const { service } = makeService({ failing: true })

    await assert.rejects(() => service.sendLink(user), 'provider down')
  })
})

test.group('EmailVerificationService.sendLinkSafely', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('absorbe une panne d’envoi : l’inscription ne doit pas échouer', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    const { service, links } = makeService({ failing: true })

    await service.sendLinkSafely(user)

    assert.lengthOf(links, 0)
  })

  test('envoie normalement sinon', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    const { service, links } = makeService()

    await service.sendLinkSafely(user)

    assert.lengthOf(links, 1)
  })
})

test.group('EmailVerificationService.resend', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('adresse non vérifiée : envoie un nouveau lien', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    const { service, links } = makeService()

    await service.resend(user)

    assert.lengthOf(links, 1)
  })

  test('adresse déjà vérifiée : EmailAlreadyVerifiedError (409), aucun envoi', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate({ emailVerified: true })
    const { service, links } = makeService()

    const error = await service.resend(user).then(
      () => null,
      (e: unknown) => e
    )

    assert.instanceOf(error, EmailAlreadyVerifiedError)
    assert.equal((error as EmailAlreadyVerifiedError).status, 409)
    assert.equal((error as EmailAlreadyVerifiedError).code, 'E_EMAIL_ALREADY_VERIFIED')
    assert.lengthOf(links, 0)
    assert.lengthOf(await activeTokens(user.id), 0)
  })
})

test.group('EmailVerificationService.verify', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('secret valide : vérifie l’adresse, consomme le jeton et renvoie l’utilisateur', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION,
    })
    const { service } = makeService()

    const result = await service.verify(token.plainToken!)

    assert.deepEqual(result, { outcome: 'verified' })
    const fresh = await User.findOrFail(user.id)
    assert.isNotNull(fresh.emailVerifiedAt)
    await token.refresh()
    assert.isNotNull(token.usedAt)
  })

  test('secret inconnu, vide, expiré ou consommé : invalid et adresse non vérifiée', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const expired = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION,
    })
    expired.expiresAt = DateTime.now().minus({ minutes: 1 })
    await expired.save()
    const used = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION,
    })
    used.usedAt = DateTime.now()
    await used.save()
    const { service } = makeService()

    const invalid = { outcome: 'invalid' }
    assert.deepEqual(await service.verify('inconnu'), invalid)
    assert.deepEqual(await service.verify(''), invalid)
    assert.deepEqual(await service.verify(expired.plainToken!), invalid)
    assert.deepEqual(await service.verify(used.plainToken!), invalid)
    const fresh = await User.findOrFail(user.id)
    assert.isNull(fresh.emailVerifiedAt)
  })
})

test.group('EmailVerificationService.requestEmailChange (#143)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('envoie un lien à la nouvelle adresse sans toucher à celle du compte', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const before = advisor.email
    const { service, changeLinks } = makeService()

    const pending = await service.requestEmailChange(advisor, change('  nouvelle@example.com '))

    assert.equal(pending, 'nouvelle@example.com')
    assert.deepEqual(
      changeLinks.map((l) => [l.userId, l.to]),
      [[advisor.id, 'nouvelle@example.com']]
    )
    const fresh = await User.findOrFail(advisor.id)
    assert.equal(fresh.email, before)
    const [row] = await activeTokens(advisor.id)
    assert.equal(row.newEmail, 'nouvelle@example.com')
    assert.equal(row.token, OnboardingToken.hash(changeLinks[0].plainToken!))
    assert.equal(await service.pendingEmailFor(advisor), 'nouvelle@example.com')
  })

  test('prévient l’adresse actuelle dès la demande', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, requestNotices, notices } = makeService()

    await service.requestEmailChange(advisor, change('Nouvelle@example.com'))

    assert.deepEqual(requestNotices, [
      { userId: advisor.id, to: advisor.email, newEmail: 'nouvelle@example.com' },
    ])
    assert.lengthOf(notices, 0)
  })

  test('mot de passe actuel faux ou absent : refus, ni jeton ni e-mail, demande en cours intacte', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const { service, changeLinks, requestNotices } = makeService()
    await service.requestEmailChange(advisor, change('premiere@example.com'))

    for (const input of [
      change('seconde@example.com', 'faux'),
      change('seconde@example.com', ''),
      { email: 'seconde@example.com' },
    ]) {
      await assert.rejects(
        () => service.requestEmailChange(advisor, input),
        InvalidCurrentPasswordError
      )
    }

    assert.lengthOf(changeLinks, 1)
    assert.lengthOf(requestNotices, 1)
    assert.lengthOf(await activeTokens(advisor.id), 1)
    assert.equal(await service.pendingEmailFor(advisor), 'premiere@example.com')
  })

  test('mot de passe faux : même refus que l’adresse soit libre ou prise', async ({ assert }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor()
    const { service } = makeService()

    for (const email of ['libre@example.com', other.email]) {
      await assert.rejects(
        () => service.requestEmailChange(advisor, change(email, 'faux')),
        InvalidCurrentPasswordError
      )
    }
  })

  test('adresse inchangée et annulation : sans mot de passe', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service } = makeService()
    await service.requestEmailChange(advisor, change('neuve@example.com'))

    assert.isNull(await service.requestEmailChange(advisor, { email: advisor.email }))
    await service.cancelEmailChange(advisor)

    assert.isNull(await service.pendingEmailFor(advisor))
  })

  test('échec de l’avis à l’adresse actuelle : demande maintenue, erreur remontée', async ({
    assert,
    cleanup,
  }) => {
    const reported: ErrorContext[] = []
    const previous = setErrorReporter({ capture: (_error, context) => reported.push(context) })
    cleanup(() => {
      setErrorReporter(previous)
    })
    const advisor = await createAdvisor()
    const { service, changeLinks } = makeService({ failingRequestNotice: true })

    const pending = await service.requestEmailChange(advisor, change('nouvelle@example.com'))

    assert.equal(pending, 'nouvelle@example.com')
    assert.lengthOf(changeLinks, 1)
    assert.equal(await service.pendingEmailFor(advisor), 'nouvelle@example.com')
    assert.deepEqual(reported, [
      { userId: advisor.id, tags: { kind: 'email_change_requested_notice' } },
    ])
  })

  test('enregistre la nouvelle adresse en minuscules', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, changeLinks } = makeService()

    assert.equal(
      await service.requestEmailChange(advisor, change('Claire.Conseil@Example.com')),
      'claire.conseil@example.com'
    )
    assert.equal(changeLinks[0].to, 'claire.conseil@example.com')
  })

  /** Revue de #143 : pas de « confirmation en attente » pour un lien jamais parti. */
  test('échec d’envoi du lien : erreur dédiée, demande annulée', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, requestNotices } = makeService({ failingChangeLink: true })

    await assert.rejects(
      () => service.requestEmailChange(advisor, change('nouvelle@example.com')),
      EmailChangeLinkNotSentError
    )
    assert.isNull(await service.pendingEmailFor(advisor))
    assert.lengthOf(await activeTokens(advisor.id), 0)
    assert.lengthOf(requestNotices, 0, 'pas d’avis si le lien n’est pas parti')
  })

  test('même adresse (casse comprise) : rien n’est envoyé', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, changeLinks } = makeService()

    assert.isNull(await service.requestEmailChange(advisor, change(advisor.email.toUpperCase())))
    assert.lengthOf(changeLinks, 0)
    assert.isNull(await service.pendingEmailFor(advisor))
  })

  test('adresse inchangée (nom seul modifié) : la demande en cours est conservée', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const { service } = makeService()

    await service.requestEmailChange(advisor, change('neuve@example.com'))
    assert.isNull(await service.requestEmailChange(advisor, change(advisor.email)))

    assert.equal(await service.pendingEmailFor(advisor), 'neuve@example.com')
  })

  test('cancelEmailChange : le lien envoyé à la nouvelle adresse devient invalide', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const onboarding = await OnboardingToken.createForUser(advisor.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const { service, changeLinks } = makeService()
    await service.requestEmailChange(advisor, change('coquille@example.com'))

    await service.cancelEmailChange(advisor)

    assert.isNull(await service.pendingEmailFor(advisor))
    assert.deepEqual(await service.verify(changeLinks[0].plainToken!), { outcome: 'invalid' })
    await advisor.refresh()
    assert.notEqual(advisor.email, 'coquille@example.com')
    await onboarding.refresh()
    assert.isNull(onboarding.usedAt, 'seuls les liens de changement sont annulés')
  })

  test('adresse d’un autre compte (casse comprise) : refus, aucun lien', async ({ assert }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor()
    const { service, changeLinks } = makeService()

    await assert.rejects(
      () => service.requestEmailChange(advisor, change(other.email.toUpperCase())),
      EmailChangeConflictError
    )
    assert.lengthOf(changeLinks, 0)
  })

  test('une seule demande en cours : la dernière adresse l’emporte, l’onboarding est intact', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const onboarding = await OnboardingToken.createForUser(advisor.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    const { service, changeLinks } = makeService()

    await service.requestEmailChange(advisor, change('premiere@example.com'))
    await service.requestEmailChange(advisor, change('seconde@example.com'))

    const active = await activeTokens(advisor.id)
    assert.sameMembers(
      active.map((t) => t.newEmail),
      [null, 'seconde@example.com']
    )
    assert.include(
      active.map((t) => t.id),
      onboarding.id
    )
    assert.equal(await service.pendingEmailFor(advisor), 'seconde@example.com')
    assert.deepEqual(await service.verify(changeLinks[0].plainToken!), { outcome: 'invalid' })
  })
})

test.group('EmailVerificationService.verify — changement d’e-mail (#143)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('applique la nouvelle adresse, la tient pour vérifiée et prévient l’ancienne', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const previous = advisor.email
    const { service, changeLinks, notices } = makeService()
    await service.requestEmailChange(advisor, change('nouvelle@example.com'))

    const result = await service.verify(changeLinks[0].plainToken!)

    assert.deepEqual(result, { outcome: 'email_changed' })
    const fresh = await User.findOrFail(advisor.id)
    assert.equal(fresh.email, 'nouvelle@example.com')
    assert.isNotNull(fresh.emailVerifiedAt)
    assert.deepEqual(notices, [
      { userId: advisor.id, to: previous, newEmail: 'nouvelle@example.com' },
    ])
    assert.isNull(await service.pendingEmailFor(fresh))
  })

  test('après le changement, un lien de vérification de l’ancienne adresse ne vérifie plus rien', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const { service, links, changeLinks } = makeService()
    await service.sendLink(user)
    await service.requestEmailChange(user, change('nouvelle@example.com'))

    assert.deepEqual(await service.verify(changeLinks[0].plainToken!), {
      outcome: 'email_changed',
    })
    await User.query().where('id', user.id).update({ emailVerifiedAt: null })

    assert.deepEqual(await service.verify(links[0].plainToken!), { outcome: 'invalid' })
    await user.refresh()
    assert.isNull(user.emailVerifiedAt)
    assert.lengthOf(await activeTokens(user.id), 0)
  })

  test('un échec de l’avis à l’ancienne adresse n’annule pas le changement', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, changeLinks } = makeService({ failingNotice: true })
    await service.requestEmailChange(advisor, change('nouvelle@example.com'))

    const result = await service.verify(changeLinks[0].plainToken!)

    assert.deepEqual(result, { outcome: 'email_changed' })
    const changed = await User.findOrFail(advisor.id)
    assert.equal(changed.email, 'nouvelle@example.com')
  })

  test('adresse prise entre l’envoi et le clic : email_taken, rien ne change', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const previous = advisor.email
    const { service, changeLinks, notices } = makeService()
    await service.requestEmailChange(advisor, change('convoitee@example.com'))
    const other = await createAdvisor()
    other.email = 'Convoitee@example.com'
    await other.save()

    const result = await service.verify(changeLinks[0].plainToken!)

    assert.deepEqual(result, { outcome: 'email_taken' })
    const unchanged = await User.findOrFail(advisor.id)
    assert.equal(unchanged.email, previous)
    assert.lengthOf(notices, 0)
  })
})

test.group('EmailVerificationService.verify — candidat archivé (#213)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('rien n’est confirmé, le lien reste valable', async ({ assert }) => {
    const { user, employee } = await createCandidate()
    const { service } = makeService()
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE,
      newEmail: 'nouvelle@example.com',
    })
    await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()

    assert.deepEqual(await service.verify(token.plainToken!), { outcome: 'archived' })
    const unchanged = await User.findOrFail(user.id)
    assert.equal(unchanged.email, user.email)
    assert.lengthOf(await activeTokens(user.id), 1)

    await employee.merge({ status: EMPLOYEES_STATUS.ACTIVE }).save()
    assert.deepEqual(await service.verify(token.plainToken!), { outcome: 'email_changed' })
  })
})
