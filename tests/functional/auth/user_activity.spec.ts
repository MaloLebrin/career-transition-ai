import User from '#models/user'
import { IMPERSONATOR_SESSION_KEY } from '#services/impersonation_service'
import { PASSWORD, withPassword } from '#tests/functional/auth/helpers'
import { createB2cCandidate, createSuperAdmin } from '#tests/support/actors'
import { setActivity } from '#tests/support/inactivity'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/** Dernière activité d'un compte (#195) : connexion, session ouverte, prise d'identité. */
test.group('Auth — dernière activité (functional)', (group) => {
  group.each.setup(() => truncateDb())

  async function dormantCandidate() {
    const { user } = await createB2cCandidate()
    await withPassword(user)
    await setActivity(user, {
      lastActivityAt: DateTime.now().minus({ years: 2, months: 11 }),
      inactivityWarnedAt: DateTime.now().minus({ days: 5 }),
    })
    return User.findOrFail(user.id)
  }

  const isFresh = (user: User) => user.lastActivityAt > DateTime.now().minus({ minutes: 1 })

  test('une connexion réussie compte, un mot de passe faux non', async ({ assert, client }) => {
    const user = await dormantCandidate()

    await client
      .post('/auth/login')
      .form({ email: user.email, password: 'mauvais-mot-de-passe' })
      .withCsrfToken()
      .redirects(0)
    await user.refresh()
    assert.isFalse(isFresh(user))
    assert.isNotNull(user.inactivityWarnedAt)

    await client
      .post('/auth/login')
      .form({ email: user.email, password: PASSWORD })
      .withCsrfToken()
      .redirects(0)
    await user.refresh()
    assert.isTrue(isFresh(user))
    assert.isNull(user.inactivityWarnedAt)
  })

  test('une page ouverte dans une session en cours compte', async ({ assert, client }) => {
    const user = await dormantCandidate()

    const response = await client.get('/dashboard/candidat').loginAs(user).withInertia()

    response.assertStatus(200)
    await user.refresh()
    assert.isTrue(isFresh(user))
    assert.isNull(user.inactivityWarnedAt)
  })

  test('« en tant que » par un super admin ne compte pas', async ({ assert, client }) => {
    const user = await dormantCandidate()
    const superAdmin = await createSuperAdmin()

    const response = await client
      .get('/dashboard/candidat')
      .loginAs(user)
      .withSession({
        [IMPERSONATOR_SESSION_KEY]: { impersonatorId: superAdmin.id, targetId: user.id },
      })
      .withInertia()

    response.assertStatus(200)
    await user.refresh()
    assert.isFalse(isFresh(user))
    assert.isNotNull(user.inactivityWarnedAt)
  })

  test('commencer une prise d’identité ne compte pas non plus', async ({ assert, client }) => {
    const user = await dormantCandidate()

    const response = await client
      .post(`/auth/impersonate/${user.id}`)
      .loginAs(await createSuperAdmin())
      .withCsrfToken()
      .redirects(0)

    response.assertStatus(302)
    await user.refresh()
    assert.isFalse(isFresh(user))
  })
})
