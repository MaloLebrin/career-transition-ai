import {
  EMAIL_CHANGE_CANCELED_MESSAGE,
  EMAIL_CHANGE_UNCHANGED_MESSAGE,
  EMAIL_CHANGED_MESSAGE,
  EMAIL_VERIFICATION_INVALID_MESSAGE,
  emailChangeRequestedMessage,
} from '#controllers/email_verification_controller'
import Employee from '#models/employee'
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
import { assertFieldErrors } from '#tests/support/validation'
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
        .json({ email: ' Nouvelle@Example.com ' })
        .redirects(0)

      request.assertHeader('location', PROFILE)
      assert.equal(request.flashMessage('success'), emailChangeRequestedMessage(NEW_EMAIL))
      assert.deepEqual(mails.recipients(), [NEW_EMAIL])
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
      // L'ancienne adresse est prévenue.
      assert.deepEqual(mails.recipients(), [NEW_EMAIL, before.account])
    })
  }

  test('possible avant la fin de l’onboarding', async ({ client, assert }) => {
    const { user } = await createB2cCandidate({ onboarded: false })

    await client.post(CHANGE).loginAs(user).withInertia().json({ email: NEW_EMAIL }).redirects(0)

    assert.deepEqual(mails.recipients(), [NEW_EMAIL])
  })

  test('annuler : le lien devient invalide, l’adresse est conservée', async ({
    client,
    assert,
  }) => {
    const actor = await createB2cCandidate()
    const before = await emailsOf(actor)
    await client.post(CHANGE).loginAs(actor.user).withInertia().json({ email: NEW_EMAIL })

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

  test('adresse actuelle, invalide ou déjà prise : refus, aucun e-mail', async ({
    client,
    assert,
  }) => {
    const { user } = await createCandidate()
    const other = await createAdvisor()
    const post = (email: string) =>
      client.post(CHANGE).loginAs(user).withInertia().json({ email }).redirects(0)

    const unchanged = await post(user.email.toUpperCase())
    assert.equal(unchanged.flashMessage('error'), EMAIL_CHANGE_UNCHANGED_MESSAGE)
    assertFieldErrors(assert, await post('pas-un-email'), ['email'])
    const taken = await post(other.email.toUpperCase())
    assert.equal(
      taken.flashMessage('error'),
      'Cette adresse e-mail est déjà utilisée par un autre compte.'
    )
    assert.lengthOf(mails.sent, 0)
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
        .json({ email: `essai-${i}@example.com` })
        .redirects(0)
    }

    const refused = await client
      .post(CHANGE)
      .loginAs(user)
      .header('Accept', 'application/json')
      .json({ email: 'encore@example.com' })
      .redirects(0)

    refused.assertStatus(429)
    assert.lengthOf(mails.sent, 5)
  })

  test('le conseiller qui consulte la fiche ne voit pas la demande en cours', async ({
    client,
  }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    await client.post(CHANGE).loginAs(user).withInertia().json({ email: NEW_EMAIL })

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
      .json({ email: NEW_EMAIL })
      .redirects(0)
    forbidden.assertStatus(403)

    const guest = await client.post(CHANGE).json({ email: NEW_EMAIL }).redirects(0)
    guest.assertHeader('location', '/auth/login')
  })
})
