import { EMAIL_VERIFICATION_INVALID_MESSAGE } from '#controllers/email_verification_controller'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import Organization from '#models/organization'
import User from '#models/user'
import { USERS_ROLES, type UserRole } from '#shared/types/advisor/roles'
import { PASSWORD, SESSION_KEY, withPassword } from '#tests/functional/auth/helpers'
import {
  fakeMail,
  type RecordingMailProvider,
  restoreMail,
} from '#tests/functional/conseiller/helpers'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createUser,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { assertFieldErrors } from '#tests/support/validation'
import { truncateDb } from '#tests/utils/db'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/**
 * Onboarding par lien email (start/routes/onboarding.ts) : l'invité ouvre
 * `/onboarding/:token`, choisit son mot de passe, et le lien est consommé.
 */
async function tokenFor(user: User, state: 'valid' | 'expired' | 'used' = 'valid') {
  const token = await OnboardingToken.createForUser(user.id, {
    purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
  })
  if (state === 'expired') {
    token.expiresAt = DateTime.now().minus({ minutes: 1 })
    await token.save()
  }
  if (state === 'used') {
    token.usedAt = DateTime.now().minus({ hours: 1 })
    await token.save()
  }
  return token
}

const NEW_PASSWORD = 'nouveau-mot-de-passe'

test.group('Onboarding — GET /onboarding/:token (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test('jeton valide : rend SetPassword avec le jeton et le nom de l’utilisateur', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user)

    const response = await client.get(`/onboarding/${token.plainToken}`).withInertia()

    const props = assertPage(assert, response, 'onboarding/SetPassword', ['token', 'userName'])
    assert.equal(props.token, token.plainToken)
    assert.equal(props.userName, user.name)
  })

  test('jeton inconnu : rend InvalidToken sans indicateur d’expiration', async ({
    assert,
    client,
  }) => {
    const response = await client.get('/onboarding/jeton-inexistant').withInertia()

    const props = assertPage(assert, response, 'onboarding/InvalidToken')
    assert.notProperty(props, 'expired')
  })

  test('jeton expiré : rend InvalidToken avec expired = true', async ({ assert, client }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user, 'expired')

    const response = await client.get(`/onboarding/${token.plainToken}`).withInertia()

    const props = assertPage(assert, response, 'onboarding/InvalidToken', ['expired'])
    assert.isTrue(props.expired)
  })

  test('jeton déjà utilisé : rend InvalidToken avec expired = false', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user, 'used')

    const response = await client.get(`/onboarding/${token.plainToken}`).withInertia()

    const props = assertPage(assert, response, 'onboarding/InvalidToken', ['expired'])
    assert.isFalse(props.expired)
  })

  test('le jeton ne fuit pas vers un autre utilisateur : SetPassword affiche le bon nom', async ({
    assert,
    client,
  }) => {
    const { user: first } = await createCandidate({ onboarded: false })
    const { user: second } = await createCandidate({ onboarded: false })
    await tokenFor(first)
    const secondToken = await tokenFor(second)

    const response = await client.get(`/onboarding/${secondToken.plainToken}`).withInertia()

    const props = assertPage(assert, response, 'onboarding/SetPassword', ['userName'])
    assert.equal(props.userName, second.name)
  })
})

test.group('Onboarding — POST /onboarding/:token (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test('jeton inconnu : redirige vers /auth/login avec un flash d’erreur', async ({
    assert,
    client,
  }) => {
    const response = await client
      .post('/onboarding/jeton-inexistant')
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/auth/login')
    response.assertFlashMessage('error', 'Lien invalide ou expiré.')
    assert.isUndefined(response.session(SESSION_KEY))
  })

  test('jeton expiré : redirige vers /auth/login sans toucher au compte', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user, 'expired')
    const passwordBefore = user.password

    const response = await client
      .post(`/onboarding/${token.plainToken}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/auth/login')
    response.assertFlashMessage('error', 'Ce lien a déjà été utilisé ou a expiré.')
    assert.isUndefined(response.session(SESSION_KEY))

    await user.refresh()
    assert.equal(user.password, passwordBefore)
  })

  test('jeton déjà utilisé : refuse de le rejouer', async ({ assert, client }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user, 'used')

    const response = await client
      .post(`/onboarding/${token.plainToken}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/auth/login')
    response.assertFlashMessage('error', 'Ce lien a déjà été utilisé ou a expiré.')
    assert.isUndefined(response.session(SESSION_KEY))
  })

  test('confirmation différente : erreur sur password_confirmation, jeton non consommé', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user)

    const response = await client
      .post(`/onboarding/${token.plainToken}`)
      .withInertia()
      .form({ password: NEW_PASSWORD, password_confirmation: 'autre-chose-123' })
      .redirects(0)

    assertFieldErrors(assert, response, ['password_confirmation'])
    await token.refresh()
    assert.isNull(token.usedAt)
    assert.isUndefined(response.session(SESSION_KEY))
  })

  test('mot de passe trop court (< 8) : erreur sur password', async ({ assert, client }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user)

    const response = await client
      .post(`/onboarding/${token.plainToken}`)
      .withInertia()
      .form({ password: 'court', password_confirmation: 'court' })
      .redirects(0)

    assertFieldErrors(assert, response, ['password'])
    await token.refresh()
    assert.isNull(token.usedAt)
  })

  test('candidat : consomme le jeton, marque l’onboarding, ouvre la session et redirige vers /dashboard/candidat', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    user.onboardingCompletedAt = null
    await user.save()
    const token = await tokenFor(user)

    const response = await client
      .post(`/onboarding/${token.plainToken}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/candidat')
    response.assertFlashMessage('success', 'Mot de passe créé. Bienvenue !')
    assert.equal(response.session(SESSION_KEY), user.id)

    await token.refresh()
    assert.isNotNull(token.usedAt)

    await user.refresh()
    assert.isNotNull(user.onboardingCompletedAt)
  })

  test('le mot de passe choisi permet ensuite de se connecter', async ({ assert, client }) => {
    // Non-régression : le contrôleur faisait `hash.make()` avant `save()`, et le
    // hook `beforeSave` de `withAuthFinder` hashait une seconde fois — le compte
    // devenait inaccessible avec le mot de passe tout juste choisi.
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user)

    await client
      .post(`/onboarding/${token.plainToken}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    const login = await client
      .post('/auth/login')
      .json({ email: user.email, password: NEW_PASSWORD })
      .redirects(0)

    assert.oneOf(login.status(), [302, 303])
    login.assertHeader('location', '/dashboard')
    assert.equal(login.session(SESSION_KEY), user.id)
  })

  test('le jeton consommé ne peut plus servir : un second POST est refusé', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate({ onboarded: false })
    const token = await tokenFor(user)

    await client
      .post(`/onboarding/${token.plainToken}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    const replay = await client
      .post(`/onboarding/${token.plainToken}`)
      .form({ password: 'encore-un-autre', password_confirmation: 'encore-un-autre' })
      .redirects(0)

    replay.assertStatus(302)
    replay.assertHeader('location', '/auth/login')
    replay.assertFlashMessage('error', 'Ce lien a déjà été utilisé ou a expiré.')
    assert.isUndefined(replay.session(SESSION_KEY))

    const page = await client.get(`/onboarding/${token.plainToken}`).withInertia()
    assertPage(assert, page, 'onboarding/InvalidToken', ['expired'])
  })

  const redirectsByRole: Array<[UserRole, string]> = [
    [USERS_ROLES.ADVISOR, '/dashboard/conseiller'],
    [USERS_ROLES.ADMIN, '/dashboard/conseiller'],
    [USERS_ROLES.EXPERT, '/dashboard/conseiller'],
    [USERS_ROLES.SUPER_ADMIN, '/dashboard/super-admin'],
  ]

  for (const [role, target] of redirectsByRole) {
    test(`rôle ${role} : redirige vers ${target} après création du mot de passe`, async ({
      assert,
      client,
    }) => {
      const user = await createUser(role)
      const token = await tokenFor(user)

      const response = await client
        .post(`/onboarding/${token.plainToken}`)
        .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
        .redirects(0)

      response.assertStatus(302)
      response.assertHeader('location', target)
      assert.equal(response.session(SESSION_KEY), user.id)
    })
  }
})

/**
 * Un lien ne sert qu'à l'usage pour lequel il a été émis.
 */
test.group('Onboarding — un usage par lien (functional)', (group) => {
  let mails: RecordingMailProvider

  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    mails = fakeMail()
    return () => restoreMail()
  })

  /** Lien de vérification reçu par un particulier au compte déjà actif. */
  async function verificationSecretFor(client: ApiClient, user: User) {
    await client
      .post('/dashboard/candidat/email-verification/resend')
      .loginAs(user)
      .withInertia()
      .redirects(0)
    return mails.emailVerificationSecret()
  }

  test('GET : un lien de vérification d’e-mail rend InvalidToken', async ({ assert, client }) => {
    const { user } = await createB2cCandidate()
    const secret = await verificationSecretFor(client, user)

    const response = await client.get(`/onboarding/${secret}`).withInertia()

    const props = assertPage(assert, response, 'onboarding/InvalidToken')
    assert.notProperty(props, 'expired')
  })

  test('POST : un lien de vérification d’e-mail est refusé, et vérifie toujours l’adresse', async ({
    assert,
    client,
  }) => {
    const { user } = await createB2cCandidate()
    const secret = await verificationSecretFor(client, user)
    const token = await OnboardingToken.findByOrFail('userId', user.id)
    const before = await User.findOrFail(user.id)

    const response = await client
      .post(`/onboarding/${secret}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/auth/login')
    response.assertFlashMessage('error', 'Lien invalide ou expiré.')
    assert.isUndefined(response.session(SESSION_KEY))
    await token.refresh()
    assert.isNull(token.usedAt)
    const after = await User.findOrFail(user.id)
    assert.equal(after.password, before.password)
    assert.isNull(after.emailVerifiedAt)

    await client.get(`/auth/verify-email/${secret}`).redirects(0)
    await after.refresh()
    assert.isNotNull(after.emailVerifiedAt)
    assert.equal(after.password, before.password)
  })

  test('un lien d’invitation est refusé sur /auth/verify-email sans être consommé, puis active le compte', async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    await client
      .post('/dashboard/conseiller/employees')
      .json({ name: 'Nadia Invitée', email: 'nadia@example.com' })
      .loginAs(advisor)
      .withInertia()
      .redirects(0)
    const secret = mails.onboardingSecret()
    const user = await User.findByOrFail('email', 'nadia@example.com')

    const verification = await client.get(`/auth/verify-email/${secret}`).redirects(0)
    verification.assertHeader('location', '/auth/login')
    verification.assertFlashMessage('error', EMAIL_VERIFICATION_INVALID_MESSAGE)
    const row = await OnboardingToken.findByOrFail('userId', user.id)
    assert.isNull(row.usedAt)
    await user.refresh()
    assert.isNull(user.emailVerifiedAt)

    const activation = await client
      .post(`/onboarding/${secret}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    activation.assertHeader('location', '/dashboard/candidat')
    assert.equal(activation.session(SESSION_KEY), user.id)
    await user.refresh()
    assert.isNotNull(user.onboardingCompletedAt)
    assert.isNotNull(user.emailVerifiedAt, 'l’activation vaut vérification de l’adresse')
  })

  test('le lien renvoyé par le conseiller active le compte et annule l’invitation précédente', async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    const { user, employee } = await createCandidate({
      organization: await Organization.findOrFail(advisor.organizationId),
      advisor,
      onboarded: false,
    })
    user.onboardingCompletedAt = null
    await user.save()
    const first = await tokenFor(user)
    await client
      .post(`/dashboard/conseiller/employees/${employee.id}/onboarding/resend`)
      .loginAs(advisor)
      .withInertia()
      .redirects(0)

    const activation = await client
      .post(`/onboarding/${mails.onboardingSecret()}`)
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)
    activation.assertHeader('location', '/dashboard/candidat')

    const replay = await client
      .post(`/onboarding/${first.plainToken}`)
      .form({ password: 'encore-un-autre', password_confirmation: 'encore-un-autre' })
      .redirects(0)
    replay.assertHeader('location', '/auth/login')
    assert.isUndefined(replay.session(SESSION_KEY))
  })

  test('après un changement de mot de passe, une invitation encore active ne sert plus', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate()
    await withPassword(user)
    const invitation = await tokenFor(user)

    await client
      .put('/dashboard/password')
      .form({
        current_password: PASSWORD,
        password: NEW_PASSWORD,
        password_confirmation: NEW_PASSWORD,
      })
      .loginAs(user)
      .withInertia()
      .redirects(0)
    const changed = await User.findOrFail(user.id)
    assert.notEqual(changed.password, user.password)

    const response = await client
      .post(`/onboarding/${invitation.plainToken}`)
      .form({ password: 'encore-un-autre', password_confirmation: 'encore-un-autre' })
      .redirects(0)

    response.assertHeader('location', '/auth/login')
    assert.isUndefined(response.session(SESSION_KEY))
    const after = await User.findOrFail(user.id)
    assert.equal(after.password, changed.password)
  })
})
