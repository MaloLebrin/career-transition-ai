import { FORGOT_PASSWORD_SENT_MESSAGE } from '#controllers/passwords_controller'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import PasswordResetToken from '#models/password_reset_token'
import User from '#models/user'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { TERMS_VERSION } from '#shared/constants/legal'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { SESSION_KEY } from '#tests/functional/auth/helpers'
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
import hash from '@adonisjs/core/services/hash'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/**
 * #227 — mêmes règles de compte pour un cabinet et un particulier : longueur du
 * mot de passe, CGU, compte désactivé après réinitialisation, lien invalide.
 */
const NEW_PASSWORD = 'nouveau-mot-de-passe'

function registration(overrides: Record<string, unknown> = {}) {
  return {
    email: 'nouveau.cabinet@example.com',
    password: 'secret123',
    name: 'Dominique Bernard',
    organizationName: 'Cabinet Nouveau',
    role: USERS_ROLES.ADVISOR,
    acceptTerms: 'on',
    ...overrides,
  }
}

async function withOldPassword(user: User, password: string) {
  user.password = password
  await user.save()
  return user
}

test.group('Règles de compte — mot de passe (#227)', (group) => {
  group.each.setup(() => truncateDb())

  test('inscription cabinet : 7 caractères refusés, 8 acceptés', async ({ assert, client }) => {
    const refused = await client
      .post('/auth/register')
      .withInertia()
      .form(registration({ password: 'abcdefg' }))
      .redirects(0)
    assertFieldErrors(assert, refused, ['password'])
    assert.lengthOf(await User.all(), 0)

    const accepted = await client
      .post('/auth/register')
      .withInertia()
      .form(registration({ password: 'abcdefgh' }))
      .redirects(0)
    accepted.assertStatus(303)
    assert.lengthOf(await User.all(), 1)
  })

  test('un ancien mot de passe de {$self.length} caractères ouvre toujours la session')
    .with(['abcdef', 'abcdefg', 'abc'])
    .run(async ({ assert, client }, password) => {
      const advisor = await withOldPassword(await createAdvisor(), password)

      const response = await client
        .post('/auth/login')
        .withInertia()
        .form({ email: advisor.email, password })
        .redirects(0)

      response.assertStatus(303)
      assert.equal(response.session(SESSION_KEY), advisor.id)
    })

  test('un ancien mot de passe court est accepté comme mot de passe actuel')
    .with(['abcdef', 'abcdefg'])
    .run(async ({ assert, client }, password) => {
      const advisor = await withOldPassword(await createAdvisor(), password)

      const response = await client
        .put('/dashboard/password')
        .loginAs(advisor)
        .withInertia()
        .form({
          current_password: password,
          password: NEW_PASSWORD,
          password_confirmation: NEW_PASSWORD,
        })
        .redirects(0)

      response.assertFlashMessage('success', 'Mot de passe modifié.')
      await advisor.refresh()
      assert.isTrue(await hash.verify(advisor.password, NEW_PASSWORD))
    })
})

test.group('Règles de compte — CGU du cabinet (#227)', (group) => {
  group.each.setup(() => truncateDb())

  test('case non cochée : refus, aucun compte créé', async ({ assert, client }) => {
    const payload = { ...registration(), acceptTerms: undefined }

    const response = await client.post('/auth/register').withInertia().form(payload).redirects(0)

    assertFieldErrors(assert, response, ['acceptTerms'])
    assert.lengthOf(await User.all(), 0)
  })

  test('case cochée : date et version des CGU enregistrées', async ({ assert, client }) => {
    await client.post('/auth/register').withInertia().form(registration()).redirects(0)

    const user = await User.findByOrFail('email', 'nouveau.cabinet@example.com')
    assert.isNotNull(user.termsAcceptedAt)
    assert.equal(user.termsVersion, TERMS_VERSION)
  })

  test('compte existant sans acceptation : se connecte, rien n’est inventé', async ({
    assert,
    client,
  }) => {
    const advisor = await withOldPassword(await createAdvisor(), 'secret123')

    const login = await client
      .post('/auth/login')
      .form({ email: advisor.email, password: 'secret123' })
      .redirects(0)
    const home = await client.get('/dashboard/conseiller').loginAs(advisor).withInertia()

    assert.equal(login.session(SESSION_KEY), advisor.id)
    home.assertStatus(200)
    await advisor.refresh()
    assert.isNull(advisor.termsAcceptedAt)
    assert.isNull(advisor.termsVersion)
  })
})

test.group('Règles de compte — compte désactivé et réinitialisation (#227)', (group) => {
  let mails: RecordingMailProvider

  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    mails = fakeMail()
    return () => restoreMail()
  })

  test('réinitialisation aboutie : dit que le compte est désactivé, sans le réactiver', async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    advisor.disabledAt = DateTime.now()
    await advisor.save()
    const token = await PasswordResetToken.createForUser(advisor.id)

    const response = await client
      .post(`/auth/password-reset/${token.plainToken}`)
      .withInertia()
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    response.assertHeader('location', '/auth/login')
    assert.isUndefined(response.flashMessage('success'))
    assert.match(response.flashMessage('error') as string, /^Mot de passe modifié.*désactivé/)
    await advisor.refresh()
    assert.isNotNull(advisor.disabledAt)
    assert.isTrue(await hash.verify(advisor.password, NEW_PASSWORD))
  })

  test('lien inconnu : le refus ne dit rien de l’état d’un compte', async ({ assert, client }) => {
    const response = await client
      .post('/auth/password-reset/inconnu')
      .withInertia()
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    assert.notMatch(response.flashMessage('error') as string, /désactivé|archivé/)
  })

  test('« mot de passe oublié » : même réponse, compte actif, désactivé, archivé ou inconnu', async ({
    assert,
    client,
  }) => {
    const active = await createAdvisor()
    const disabled = await createAdvisor()
    disabled.disabledAt = DateTime.now()
    await disabled.save()
    const { user: archived, employee } = await createCandidate()
    employee.status = EMPLOYEES_STATUS.ARCHIVED
    await employee.save()

    for (const email of [active.email, disabled.email, archived.email, 'inconnu@example.com']) {
      const response = await client
        .post('/auth/forgot-password')
        .withInertia()
        .header('referer', '/auth/forgot-password')
        .form({ email })
        .redirects(0)

      response.assertStatus(302)
      response.assertHeader('location', '/auth/forgot-password')
      response.assertFlashMessage('success', FORGOT_PASSWORD_SENT_MESSAGE)
      assert.isUndefined(response.flashMessage('error'))
    }
    assert.notInclude(mails.recipients(), archived.email)
  })

  test('candidat de cabinet archivé : refus expliqué, mot de passe et fiche inchangés', async ({
    assert,
    client,
  }) => {
    const { user, employee } = await createCandidate()
    employee.status = EMPLOYEES_STATUS.ARCHIVED
    await employee.save()
    const token = await PasswordResetToken.createForUser(user.id)

    const response = await client
      .post(`/auth/password-reset/${token.plainToken}`)
      .withInertia()
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    assert.isUndefined(response.flashMessage('success'))
    assert.match(response.flashMessage('error') as string, /archivé/)
    await user.refresh()
    await employee.refresh()
    assert.isFalse(await hash.verify(user.password, NEW_PASSWORD))
    assert.equal(employee.status, EMPLOYEES_STATUS.ARCHIVED)
  })

  test('particulier archivé : garde son accès, peut se connecter après réinitialisation', async ({
    assert,
    client,
  }) => {
    const { user, employee } = await createB2cCandidate()
    employee.status = EMPLOYEES_STATUS.ARCHIVED
    await employee.save()
    const token = await PasswordResetToken.createForUser(user.id)

    const response = await client
      .post(`/auth/password-reset/${token.plainToken}`)
      .withInertia()
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)

    response.assertFlashMessage('success', 'Mot de passe modifié. Vous pouvez vous connecter.')
    const login = await client
      .post('/auth/login')
      .form({ email: user.email, password: NEW_PASSWORD })
      .redirects(0)
    assert.equal(login.session(SESSION_KEY), user.id)
  })
})

test.group('Règles de compte — lien d’activation invalide (#227)', (group) => {
  let mails: RecordingMailProvider

  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    mails = fakeMail()
    return () => restoreMail()
  })

  async function expiredLinkFor(user: User) {
    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    token.expiresAt = DateTime.now().minus({ minutes: 1 })
    await token.save()
    return token.plainToken
  }

  test('lien expiré : le public suit le rôle de l’invité, sans autre information', async ({
    assert,
    client,
  }) => {
    const { user: candidate } = await createCandidate({ onboarded: false })
    const cases: Array<[User, string]> = [
      [candidate, 'candidate'],
      [await createAdvisor(), 'team'],
      [await createUser(USERS_ROLES.EXPERT), 'team'],
    ]

    for (const [user, audience] of cases) {
      const response = await client.get(`/onboarding/${await expiredLinkFor(user)}`).withInertia()
      const props = assertPage(assert, response, 'onboarding/InvalidToken', ['audience'])
      assert.equal(props.audience, audience)
      assert.isTrue(props.expired)
      assert.notInclude(JSON.stringify(props), user.email)
    }
  })

  test('lien inconnu : aucun public annoncé', async ({ assert, client }) => {
    const response = await client.get('/onboarding/inconnu').withInertia()

    const props = assertPage(assert, response, 'onboarding/InvalidToken', ['audience'])
    assert.isNull(props.audience)
  })

  /** Le conseil affiché (« Mot de passe oublié ») débloque vraiment un compte jamais activé. */
  test('conseiller invité au lien expiré : « mot de passe oublié » lui ouvre l’accès', async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    advisor.onboardingCompletedAt = null
    await advisor.save()
    await expiredLinkFor(advisor)

    await client.post('/auth/forgot-password').withInertia().form({ email: advisor.email })
    await client
      .post(`/auth/password-reset/${mails.passwordResetSecret()}`)
      .withInertia()
      .form({ password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })
      .redirects(0)
    const login = await client
      .post('/auth/login')
      .form({ email: advisor.email, password: NEW_PASSWORD })
      .redirects(0)

    assert.equal(login.session(SESSION_KEY), advisor.id)
    const home = await client
      .get('/dashboard/conseiller')
      .loginAs(await User.findOrFail(advisor.id))
    home.assertStatus(200)
  })
})
