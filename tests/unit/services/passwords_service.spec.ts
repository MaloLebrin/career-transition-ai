import { setActivity } from '#tests/support/inactivity'
import { CandidateArchivedError } from '#exceptions/auth_errors'
import { EmployeeArchivedError } from '#exceptions/employee_errors'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { OnboardingTokenFactory } from '#database/factories/onboarding_token_factory'
import { PasswordResetTokenFactory } from '#database/factories/password_reset_token_factory'
import {
  InvalidCurrentPasswordError,
  InvalidPasswordResetTokenError,
} from '#exceptions/password_errors'
import { SuperAdminUserNotFoundError } from '#exceptions/super_admin_user_errors'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import PasswordResetToken, { PASSWORD_RESET_TOKEN_TTL_MINUTES } from '#models/password_reset_token'
import User from '#models/user'
import type { PasswordMailService } from '#services/mail/password_mail_service'
import { OnboardingTokensService } from '#services/onboarding_tokens_service'
import { PasswordsService } from '#services/passwords_service'
import { PASSWORD, withPassword } from '#tests/functional/auth/helpers'
import {
  createAdmin,
  createAdvisor,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
} from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import hash from '@adonisjs/core/services/hash'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const NEW_PASSWORD = 'nouveau-mot-de-passe'

/** Double de `PasswordMailService` : garde les envois, peut simuler une panne. */
function makeService(options: { failing?: boolean } = {}) {
  const resetLinks: Array<{ userId: number; plainToken?: string }> = []
  const changed: number[] = []
  const mails = {
    async sendResetLink({ user, token }: { user: User; token: PasswordResetToken }) {
      if (options.failing) throw new Error('provider down')
      resetLinks.push({ userId: user.id, plainToken: token.plainToken })
    },
    async sendPasswordChanged({ user }: { user: User }) {
      if (options.failing) throw new Error('provider down')
      changed.push(user.id)
    },
  } as unknown as PasswordMailService
  return { service: new PasswordsService(mails), resetLinks, changed }
}

async function activeTokens(userId: number) {
  return PasswordResetToken.query().where('userId', userId).whereNull('usedAt')
}

test.group('PasswordsService.requestReset', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('crée un jeton haché valable 1 h et envoie son secret par e-mail', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, resetLinks } = makeService()

    await service.requestReset(advisor.email)

    assert.lengthOf(resetLinks, 1)
    const [sent] = resetLinks
    assert.equal(sent.userId, advisor.id)
    const [row] = await activeTokens(advisor.id)
    // La base ne garde que l'empreinte du secret envoyé.
    assert.equal(row.token, PasswordResetToken.hash(sent.plainToken!))
    assert.notEqual(row.token, sent.plainToken)
    const ttl = row.expiresAt.diff(DateTime.now(), 'minutes').minutes
    assert.closeTo(ttl, PASSWORD_RESET_TOKEN_TTL_MINUTES, 1)
  })

  test('retrouve le compte sans tenir compte de la casse ni des espaces', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, resetLinks } = makeService()

    await service.requestReset(`  ${advisor.email.toUpperCase()} `)

    assert.lengthOf(resetLinks, 1)
  })

  test('e-mail inconnu : ne fait rien et ne lève pas', async ({ assert }) => {
    const { service, resetLinks } = makeService()

    await service.requestReset('personne@example.com')

    assert.lengthOf(resetLinks, 0)
    assert.lengthOf(await PasswordResetToken.all(), 0)
  })

  test('une nouvelle demande invalide le lien précédent', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service, resetLinks } = makeService()

    await service.requestReset(advisor.email)
    await service.requestReset(advisor.email)

    const active = await activeTokens(advisor.id)
    assert.lengthOf(active, 1)
    assert.equal(active[0].token, PasswordResetToken.hash(resetLinks[1].plainToken!))
  })

  test('un échec d’envoi ne remonte pas (pas d’énumération des comptes)', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { service } = makeService({ failing: true })

    await assert.doesNotReject(() => service.requestReset(advisor.email))
  })
})

test.group('PasswordsService.sendResetLinkTo', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('envoie un lien sans toucher au mot de passe', async ({ assert }) => {
    await createPlatformOrganization()
    const advisor = await withPassword(await createAdvisor())
    const { service, resetLinks } = makeService()

    const user = await service.sendResetLinkTo(advisor.id)

    assert.equal(user.id, advisor.id)
    assert.lengthOf(resetLinks, 1)
    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, PASSWORD))
  })

  test('utilisateur inconnu → SuperAdminUserNotFoundError', async ({ assert }) => {
    await createPlatformOrganization()
    const { service } = makeService()

    for (const id of [999999, Number.NaN]) {
      await assert.rejects(() => service.sendResetLinkTo(id), SuperAdminUserNotFoundError)
    }
  })

  test('hors périmètre du super admin → 404, rien n’est créé ni envoyé (#229)', async ({
    assert,
  }) => {
    const platform = await createPlatformOrganization()
    const outOfScope = [
      await createSuperAdmin(),
      await createSuperAdmin(await createOrganization()),
      await createInHouseExpert(),
      await createAdmin(platform),
    ]
    const { service, resetLinks } = makeService()

    for (const user of outOfScope) {
      await assert.rejects(() => service.sendResetLinkTo(user.id), SuperAdminUserNotFoundError)
      assert.lengthOf(await activeTokens(user.id), 0)
    }
    assert.lengthOf(resetLinks, 0)
  })
})

test.group('PasswordsService.resetWithToken', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('enregistre le mot de passe, consomme le lien et confirme par e-mail', async ({
    assert,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    const token = await PasswordResetToken.createForUser(advisor.id)
    const { service, changed } = makeService()

    const user = await service.resetWithToken(token.plainToken!, NEW_PASSWORD)

    assert.equal(user.id, advisor.id)
    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, NEW_PASSWORD))
    await token.refresh()
    assert.isFalse(token.isValid())
    assert.deepEqual(changed, [advisor.id])
  })

  test('termine l’onboarding d’un compte qui ne l’avait pas fait', async ({ assert }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await PasswordResetToken.createForUser(user.id)
    const { service } = makeService()

    await service.resetWithToken(token.plainToken!, NEW_PASSWORD)

    const reloaded = await User.findOrFail(user.id)
    assert.isNotNull(reloaded.onboardingCompletedAt)
  })

  test('réinitialiser son mot de passe compte comme activité (#195)', async ({ assert }) => {
    const { user } = await createCandidate()
    await setActivity(user, {
      lastActivityAt: DateTime.now().minus({ years: 2 }),
      inactivityWarnedAt: DateTime.now(),
    })
    const token = await PasswordResetToken.createForUser(user.id)

    await makeService().service.resetWithToken(token.plainToken!, NEW_PASSWORD)

    await user.refresh()
    assert.isTrue(user.lastActivityAt > DateTime.now().minus({ minutes: 1 }))
    assert.isNull(user.inactivityWarnedAt)
  })

  test('lien inconnu, expiré ou déjà utilisé → InvalidPasswordResetTokenError', async ({
    assert,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    const expired = await PasswordResetTokenFactory.merge({ userId: advisor.id })
      .apply('expired')
      .create()
    const used = await PasswordResetTokenFactory.merge({ userId: advisor.id })
      .apply('used')
      .create()
    const { service, changed } = makeService()

    for (const secret of ['inconnu', expired.plainToken!, used.plainToken!, expired.token]) {
      await assert.rejects(
        () => service.resetWithToken(secret, NEW_PASSWORD),
        InvalidPasswordResetTokenError
      )
    }
    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, PASSWORD))
    assert.lengthOf(changed, 0)
  })

  test('le mot de passe reste enregistré si l’e-mail de confirmation échoue', async ({
    assert,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    const token = await PasswordResetToken.createForUser(advisor.id)
    const { service } = makeService({ failing: true })

    await service.resetWithToken(token.plainToken!, NEW_PASSWORD)

    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, NEW_PASSWORD))
  })
})

test.group('PasswordsService.change', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('change le mot de passe, invalide les liens en cours et confirme par e-mail', async ({
    assert,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    await PasswordResetToken.createForUser(advisor.id)
    const { service, changed } = makeService()

    await service.change(advisor, { currentPassword: PASSWORD, password: NEW_PASSWORD })

    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, NEW_PASSWORD))
    assert.lengthOf(await activeTokens(advisor.id), 0)
    assert.deepEqual(changed, [advisor.id])
  })

  test('mot de passe actuel faux → InvalidCurrentPasswordError, rien ne change', async ({
    assert,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    const { service, changed } = makeService()

    await assert.rejects(
      () => service.change(advisor, { currentPassword: 'faux', password: NEW_PASSWORD }),
      InvalidCurrentPasswordError
    )

    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, PASSWORD))
    assert.lengthOf(changed, 0)
  })
})

/**
 * Choisir un mot de passe périme les invitations et la demande de changement
 * d'e-mail du compte, pas la simple vérification d'adresse.
 */
test.group('PasswordsService — autres liens du compte', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function createLinks(userId: number) {
    await OnboardingTokenFactory.merge({ userId }).create()
    await OnboardingTokenFactory.merge({ userId }).apply('emailVerification').create()
    await OnboardingTokenFactory.merge({ userId }).apply('emailChange').create()
  }

  async function activePurposes(userId: number) {
    const tokens = await OnboardingToken.query().where('userId', userId).whereNull('usedAt')
    return tokens.map((token) => token.purpose)
  }

  const ALL = Object.values(ONBOARDING_TOKEN_PURPOSES)
  const KEPT = [ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION]

  test('une réinitialisation ne garde que la vérification d’adresse, les autres comptes sont intacts', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor()
    await createLinks(advisor.id)
    await createLinks(other.id)
    const token = await PasswordResetToken.createForUser(advisor.id)
    const { service } = makeService()

    await service.resetWithToken(token.plainToken!, NEW_PASSWORD)

    assert.sameMembers(await activePurposes(advisor.id), KEPT)
    assert.sameMembers(await activePurposes(other.id), ALL)
  })

  test('un changement de mot de passe fait de même', async ({ assert }) => {
    const advisor = await withPassword(await createAdvisor())
    const other = await createAdvisor()
    await createLinks(advisor.id)
    await createLinks(other.id)
    const { service } = makeService()

    await service.change(advisor, { currentPassword: PASSWORD, password: NEW_PASSWORD })

    assert.sameMembers(await activePurposes(advisor.id), KEPT)
    assert.sameMembers(await activePurposes(other.id), ALL)
  })

  test('mot de passe actuel faux ou écriture en échec : aucun lien n’est annulé', async ({
    assert,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    await createLinks(advisor.id)
    const { service } = makeService()

    await assert.rejects(
      () => service.change(advisor, { currentPassword: 'faux', password: NEW_PASSWORD }),
      InvalidCurrentPasswordError
    )
    assert.sameMembers(await activePurposes(advisor.id), ALL)

    // Dernière écriture de la transaction en échec : mot de passe et liens restent ensemble.
    class FailingTokens extends OnboardingTokensService {
      public async invalidateOnPasswordChange(
        ...args: Parameters<OnboardingTokensService['invalidateOnPasswordChange']>
      ) {
        await super.invalidateOnPasswordChange(...args)
        throw new Error('write failed')
      }
    }
    const failing = new PasswordsService({} as PasswordMailService, undefined, new FailingTokens())
    await assert.rejects(
      () => failing.change(advisor, { currentPassword: PASSWORD, password: NEW_PASSWORD }),
      'write failed'
    )
    assert.sameMembers(await activePurposes(advisor.id), ALL)
    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, PASSWORD))
  })

  test('une simple demande de réinitialisation n’annule rien', async ({ assert }) => {
    const advisor = await createAdvisor()
    await createLinks(advisor.id)
    const { service } = makeService()

    await service.requestReset(advisor.email)

    assert.sameMembers(await activePurposes(advisor.id), ALL)
  })
})

test.group('PasswordsService.assertCurrentPassword', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('accepte le mot de passe actuel, refuse un faux ou une absence sur le champ', async ({
    assert,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    const { service } = makeService()

    await service.assertCurrentPassword(advisor, PASSWORD)

    for (const [value, message] of [
      ['faux', 'Le mot de passe actuel est incorrect.'],
      ['', 'Saisissez votre mot de passe actuel.'],
      [undefined, 'Saisissez votre mot de passe actuel.'],
    ] as const) {
      const error = await service.assertCurrentPassword(advisor, value).then(
        () => null,
        (e: unknown) => e
      )
      assert.instanceOf(error, InvalidCurrentPasswordError)
      assert.equal((error as InvalidCurrentPasswordError).message, message)
      assert.equal((error as InvalidCurrentPasswordError).field, 'current_password')
    }
  })
})

test.group('PasswordsService — candidat archivé (#213)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function archivedCandidate() {
    const candidate = await createCandidate()
    await candidate.employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    return candidate
  }

  test('mot de passe oublié : rien n’est créé ni envoyé, sans erreur', async ({ assert }) => {
    const { user } = await archivedCandidate()
    const { service, resetLinks } = makeService()

    await service.requestReset(user.email)

    assert.lengthOf(resetLinks, 0)
    assert.lengthOf(await activeTokens(user.id), 0)
  })

  test('lien demandé par le super admin : refusé', async ({ assert }) => {
    await createPlatformOrganization()
    const { user } = await archivedCandidate()
    const { service, resetLinks } = makeService()

    await assert.rejects(() => service.sendResetLinkTo(user.id), EmployeeArchivedError)
    assert.lengthOf(resetLinks, 0)
  })

  test('lien déjà reçu : refusé sans être consommé ni changer le mot de passe', async ({
    assert,
  }) => {
    const { user } = await archivedCandidate()
    const token = await PasswordResetToken.createForUser(user.id)
    const before = user.password
    const { service, changed } = makeService()

    await assert.rejects(
      () => service.resetWithToken(token.plainToken!, NEW_PASSWORD),
      CandidateArchivedError
    )

    assert.lengthOf(await activeTokens(user.id), 1)
    const unchanged = await User.findOrFail(user.id)
    assert.equal(unchanged.password, before)
    assert.lengthOf(changed, 0)
  })
})
