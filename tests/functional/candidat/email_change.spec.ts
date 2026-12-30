import {
  EMAIL_CHANGE_CANCELED_MESSAGE,
  EMAIL_CHANGE_UNCHANGED_MESSAGE,
  EMAIL_CHANGED_MESSAGE,
  EMAIL_VERIFICATION_INVALID_MESSAGE,
  emailChangeRequestedMessage,
} from '#controllers/email_verification_controller'
import Employee from '#models/employee'
import OnboardingToken from '#models/onboarding_token'
import User from '#models/user'
import {
  fakeMail,
  type RecordingMailProvider,
  restoreMail,
} from '#tests/functional/conseiller/helpers'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createOrganization,
  type CandidateActor,
} from '#tests/support/actors'
import { assertFieldErrors, inertiaErrors } from '#tests/support/validation'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Adresse e-mail du candidat : un seul parcours, la demande de changement
 * confirmée par un lien envoyé à la nouvelle adresse (même service que le
 * profil conseiller, #143). Ni le profil ni l'onboarding ne la modifient.
 */
const PROFILE = '/dashboard/candidat/profile'
const ONBOARDING = '/dashboard/candidat/onboarding'
const CHANGE = '/dashboard/candidat/profile/email-change'
const RESEND = '/dashboard/candidat/email-verification/resend'
const VERIFY = (secret: string) => `/auth/verify-email/${secret}`
const NEW_EMAIL = 'nouvelle@example.com'
/** Mot de passe des comptes de `UserFactory`. */
const PASSWORD = 'password'

const ACCOUNTS: Array<{ label: string; create: () => Promise<CandidateActor> }> = [
  { label: 'B2B', create: () => createCandidate() },
  { label: 'B2C vérifié', create: () => createB2cCandidate({ emailVerified: true }) },
  { label: 'B2C non vérifié', create: () => createB2cCandidate() },
]

async function emailsOf({ user, employee }: CandidateActor) {
  const [account, record] = await Promise.all([
    User.findOrFail(user.id),
    Employee.findOrFail(employee.id),
  ])
  return { account: account.email, record: record.email, verifiedAt: account.emailVerifiedAt }
}

test.group('Candidat — changement d’adresse e-mail', (group) => {
  let mails: RecordingMailProvider

  group.each.setup(async () => {
    const truncate = await truncateDb()
    mails = fakeMail()
    return async () => {
      restoreMail()
      await truncate()
    }
  })

  for (const url of [PROFILE, ONBOARDING]) {
    test(`PUT ${url} : l’adresse n’est pas modifiable, les autres champs oui`, async ({
      client,
      assert,
    }) => {
      for (const { create } of ACCOUNTS) {
        const actor = await create()
        const before = await emailsOf(actor)

        const response = await client
          .put(url)
          .loginAs(actor.user)
          .json({ name: 'Camille Martin', email: NEW_EMAIL })
          .redirects(0)

        response.assertStatus(302)
        const after = await emailsOf(actor)
        assert.equal(after.account, before.account)
        assert.equal(after.record, before.record)
        assert.equal(after.verifiedAt?.toMillis(), before.verifiedAt?.toMillis())
        await actor.employee.refresh()
        assert.equal(actor.employee.name, 'Camille Martin')
      }
      assert.lengthOf(mails.sent, 0)
    })
  }

  for (const { label, create } of ACCOUNTS) {
    test(`${label} : lien envoyé à la nouvelle adresse, compte et fiche changent au clic`, async ({
      client,
      assert,
    }) => {
      const actor = await create()
      const before = await emailsOf(actor)

      const request = await client
        .post(CHANGE)
        .loginAs(actor.user)
        .withInertia()
        .header('referer', PROFILE)
        .json({ email: ' Nouvelle@Example.com ', current_password: PASSWORD })
        .redirects(0)

      request.assertHeader('location', PROFILE)
      assert.equal(request.flashMessage('success'), emailChangeRequestedMessage(NEW_EMAIL))
      // L'adresse actuelle est prévenue dès la demande, sans la nouvelle en entier.
      assert.deepEqual(mails.recipients(), [NEW_EMAIL, before.account])
      assert.notInclude(mails.sent[1].text ?? '', NEW_EMAIL)
      const waiting = await emailsOf(actor)
      assert.equal(waiting.account, before.account)
      assert.equal(waiting.record, before.record)
      const page = await client.get(PROFILE).loginAs(actor.user).withInertia()
      page.assertInertiaPropsContains({ pendingEmail: NEW_EMAIL })

      const verify = await client
        .get(VERIFY(mails.emailVerificationSecret(0)))
        .loginAs(actor.user)
        .redirects(0)

      verify.assertHeader('location', '/dashboard/candidat')
      assert.equal(verify.flashMessage('success'), EMAIL_CHANGED_MESSAGE)
      const after = await emailsOf(actor)
      assert.equal(after.account, NEW_EMAIL)
      assert.equal(after.record, NEW_EMAIL)
      // Prérequis au paiement d'un particulier (#98) : la nouvelle adresse est vérifiée.
      assert.isNotNull(after.verifiedAt)
      // L'ancienne adresse est prévenue de nouveau, une fois le changement fait.
      assert.deepEqual(mails.recipients(), [NEW_EMAIL, before.account, before.account])
      assert.notInclude(mails.sent[2].text ?? '', NEW_EMAIL)
    })
  }

  test('possible avant la fin de l’onboarding', async ({ client, assert }) => {
    const { user } = await createB2cCandidate({ onboarded: false })

    await client
      .post(CHANGE)
      .loginAs(user)
      .withInertia()
      .json({ email: NEW_EMAIL, current_password: PASSWORD })
      .redirects(0)

    assert.deepEqual(mails.recipients(), [NEW_EMAIL, user.email])
  })

  test('annuler : le lien devient invalide, l’adresse est conservée', async ({
    client,
    assert,
  }) => {
    const actor = await createB2cCandidate()
    const before = await emailsOf(actor)
    await client
      .post(CHANGE)
      .loginAs(actor.user)
      .withInertia()
      .json({ email: NEW_EMAIL, current_password: PASSWORD })

    const cancel = await client
      .delete(CHANGE)
      .loginAs(actor.user)
      .withInertia()
      .header('referer', PROFILE)
      .redirects(0)

    cancel.assertHeader('location', PROFILE)
    assert.equal(cancel.flashMessage('success'), EMAIL_CHANGE_CANCELED_MESSAGE)
    const page = await client.get(PROFILE).loginAs(actor.user).withInertia()
    page.assertStatus(200)
    page.assertInertiaPropsContains({ pendingEmail: null })
    const verify = await client.get(VERIFY(mails.emailVerificationSecret(0))).redirects(0)
    assert.equal(verify.flashMessage('error'), EMAIL_VERIFICATION_INVALID_MESSAGE)
    const after = await emailsOf(actor)
    assert.equal(after.account, before.account)
  })

  test('adresse actuelle, invalide, déjà prise ou lien non envoyé : refus sur le champ, aucun e-mail', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    const other = await createAdvisor()
    const post = (email: string) =>
      client
        .post(CHANGE)
        .loginAs(user)
        .withInertia()
        .json({ email, current_password: PASSWORD })
        .redirects(0)

    const unchanged = await post(user.email.toUpperCase())
    assert.equal(unchanged.flashMessage('error'), EMAIL_CHANGE_UNCHANGED_MESSAGE)
    assertFieldErrors(assert, unchanged, ['email'])
    assertFieldErrors(assert, await post('pas-un-email'), ['email'])
    const taken = await post(other.email.toUpperCase())
    assert.equal(
      taken.flashMessage('error'),
      'Cette adresse e-mail est déjà utilisée par un autre compte.'
    )
    // Sans erreur de champ, `useForm` tiendrait l'envoi pour réussi et viderait la saisie.
    assertFieldErrors(assert, taken, ['email'])
    assert.lengthOf(mails.sent, 0)

    const before = await emailsOf({ user, employee })
    mails.failing = true
    const notSent = await post(NEW_EMAIL)
    assertFieldErrors(assert, notSent, ['email'])
    assert.isUndefined(notSent.flashMessage('success'))
    assert.deepEqual(await emailsOf({ user, employee }), before)
  })

  test('5 envois par quart d’heure et par compte, renvoi du lien de vérification compris', async ({
    client,
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    await client.post(RESEND).loginAs(user).withInertia().redirects(0)
    for (let i = 0; i < 4; i++) {
      await client
        .post(CHANGE)
        .loginAs(user)
        .withInertia()
        .json({ email: `essai-${i}@example.com`, current_password: PASSWORD })
        .redirects(0)
    }

    const refused = await client
      .post(CHANGE)
      .loginAs(user)
      .header('Accept', 'application/json')
      .json({ email: 'encore@example.com', current_password: PASSWORD })
      .redirects(0)

    refused.assertStatus(429)
    // Un renvoi, puis quatre demandes : le lien et l'avis à l'adresse actuelle.
    assert.lengthOf(mails.sent, 9)
  })

  test('mot de passe actuel faux ou absent : erreur sur le champ, ni jeton ni e-mail', async ({
    client,
    assert,
  }) => {
    for (const { create } of ACCOUNTS) {
      const { user } = await create()
      const other = await createAdvisor()
      const post = (payload: Record<string, unknown>) =>
        client
          .post(CHANGE)
          .loginAs(user)
          .withInertia()
          .header('referer', PROFILE)
          .json(payload)
          .redirects(0)

      // Même réponse que l'adresse soit libre ou déjà prise.
      for (const email of [NEW_EMAIL, other.email]) {
        const wrong = await post({ email, current_password: 'pas-le-bon' })
        wrong.assertHeader('location', PROFILE)
        assert.equal(wrong.flashMessage('error'), 'Le mot de passe actuel est incorrect.')
        assert.deepEqual(inertiaErrors(wrong), {
          current_password: ['Le mot de passe actuel est incorrect.'],
        })
        assert.notInclude(JSON.stringify(wrong.flashMessages()), 'pas-le-bon')
      }
      assertFieldErrors(assert, await post({ email: NEW_EMAIL }), ['current_password'])
    }
    assert.lengthOf(mails.sent, 0)
    assert.lengthOf(await OnboardingToken.all(), 0)
  })

  test('formulaire HTML refusé : le mot de passe actuel n’est pas gardé avec la saisie', async ({
    client,
    assert,
  }) => {
    const { user } = await createCandidate()

    const response = await client
      .post(CHANGE)
      .loginAs(user)
      .header('Accept', 'text/html')
      .form({ email: 'pas-un-email', current_password: 'secret-saisi' })
      .redirects(0)

    assertFieldErrors(assert, response, ['email'])
    assert.equal(response.flashMessage('email'), 'pas-un-email')
    assert.notInclude(JSON.stringify(response.flashMessages()), 'secret-saisi')
  })

  test('les essais de mot de passe sont bornés à 5 par quart d’heure, le bon compris', async ({
    client,
    assert,
  }) => {
    const { user } = await createCandidate()
    const post = (password: string) =>
      client
        .post(CHANGE)
        .loginAs(user)
        .header('Accept', 'application/json')
        .json({ email: NEW_EMAIL, current_password: password })
        .redirects(0)

    for (let i = 0; i < 5; i++) {
      const wrong = await post(`faux-${i}`)
      wrong.assertStatus(422)
    }

    const refused = await post(PASSWORD)
    refused.assertStatus(429)
    assert.lengthOf(mails.sent, 0)
  })

  test('le conseiller qui consulte la fiche ne voit pas la demande en cours', async ({
    client,
  }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    await client
      .post(CHANGE)
      .loginAs(user)
      .withInertia()
      .json({ email: NEW_EMAIL, current_password: PASSWORD })

    const page = await client
      .get(`/dashboard/conseiller/employees/${employee.id}/profile`)
      .loginAs(advisor)
      .withInertia()

    page.assertStatus(200)
    page.assertInertiaPropsContains({ pendingEmail: null })
  })

  test('réservé aux candidats connectés', async ({ client }) => {
    const advisor = await createAdvisor()

    const forbidden = await client
      .post(CHANGE)
      .loginAs(advisor)
      .json({ email: NEW_EMAIL, current_password: PASSWORD })
      .redirects(0)
    forbidden.assertStatus(403)

    const guest = await client
      .post(CHANGE)
      .json({ email: NEW_EMAIL, current_password: PASSWORD })
      .redirects(0)
    guest.assertHeader('location', '/auth/login')
  })
})

/** Particulier qui s'est trompé d'adresse à l'inscription (#236), onboarding non terminé. */
test.group('Particulier — adresse mal saisie à l’inscription', (group) => {
  let mails: RecordingMailProvider

  group.each.setup(async () => {
    const truncate = await truncateDb()
    mails = fakeMail()
    return async () => {
      restoreMail()
      await truncate()
    }
  })

  test('correction depuis l’onboarding : adresse vérifiée, ancien lien mort, message affiché', async ({
    client,
    assert,
  }) => {
    const actor = await createB2cCandidate({ onboarded: false })
    await client.post(RESEND).loginAs(actor.user).redirects(0)
    const oldSecret = mails.emailVerificationSecret(0)

    const request = await client
      .post(CHANGE)
      .loginAs(actor.user)
      .withInertia()
      .header('referer', ONBOARDING)
      .json({ email: NEW_EMAIL, current_password: PASSWORD })
      .redirects(0)
    request.assertHeader('location', ONBOARDING)

    const page = await client.get(ONBOARDING).loginAs(actor.user).withInertia()
    assert.equal(page.inertiaProps.pendingEmail, NEW_EMAIL)

    const change = mails.recipients().indexOf(NEW_EMAIL)
    // Redirections suivies : le message survit au renvoi vers l'onboarding.
    const confirmed = await client
      .get(VERIFY(mails.emailVerificationSecret(change)))
      .loginAs(actor.user)
    assert.include(confirmed.text(), EMAIL_CHANGED_MESSAGE)

    const after = await emailsOf(actor)
    assert.equal(after.account, NEW_EMAIL)
    assert.equal(after.record, NEW_EMAIL)
    assert.isNotNull(after.verifiedAt)

    const stale = await client.get(VERIFY(oldSecret)).redirects(0)
    stale.assertFlashMessage('error', EMAIL_VERIFICATION_INVALID_MESSAGE)
    const final = await emailsOf(actor)
    assert.equal(final.account, NEW_EMAIL)
  })
})
