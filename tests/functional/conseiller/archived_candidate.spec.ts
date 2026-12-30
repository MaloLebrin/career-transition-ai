import { PasswordResetTokenFactory } from '#database/factories/password_reset_token_factory'
import SendNotificationEmailJob from '#jobs/send_notification_email_job'
import type Employee from '#models/employee'
import Notification from '#models/notification'
import OnboardingToken, {
  ONBOARDING_TOKEN_PURPOSES,
  type OnboardingTokenPurpose,
} from '#models/onboarding_token'
import type PasswordResetToken from '#models/password_reset_token'
import User from '#models/user'
import { MailService } from '#services/mail/mail_service'
import type { MailMessage } from '#services/mail/types'
import { NotificationService } from '#services/notification_service'
import { ADVISOR_UNARCHIVED_EMPLOYEES_PATH } from '#shared/constants/advisor_home'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { SUPER_ADMIN_PATHS } from '#shared/constants/super_admin'
import { PASSWORD, SESSION_KEY, withPassword } from '#tests/functional/auth/helpers'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createSuperAdmin,
  type CandidateActor,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import app from '@adonisjs/core/services/app'
import hash from '@adonisjs/core/services/hash'
import type { Assert } from '@japa/assert'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/**
 * Archiver un candidat coupe sa connexion et ses notifications, et la
 * restauration lui rend tout (#213). Chaque porte d'entrée est vérifiée sur une
 * fiche archivée puis restaurée.
 */
const BASE = '/dashboard/conseiller/employees'
const ARCHIVED_MESSAGE =
  'Votre accompagnement est archivé : votre espace est fermé pour le moment. Contactez votre conseiller pour le rouvrir.'

let outbox: MailMessage[] = []

function captureMails() {
  const original = MailService.prototype.send
  outbox = []
  MailService.prototype.send = async (message) => {
    outbox.push(message)
  }
  return () => {
    MailService.prototype.send = original
  }
}

async function followedCandidate(options: { onboarded?: boolean } = {}) {
  const organization = await createOrganization()
  const advisor = await createAdvisor(organization)
  const candidate = await createCandidate({ organization, advisor, ...options })
  await withPassword(candidate.user)
  return { organization, advisor, ...candidate }
}

async function setArchived(employee: Employee) {
  await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
}

function login(client: ApiClient, email: string, password: string = PASSWORD) {
  return client
    .post('/auth/login')
    .header('referer', '/auth/login')
    .withInertia()
    .form({ email, password })
    .redirects(0)
}

function act(client: ApiClient, as: User, employee: Employee, action: string) {
  return client.post(`${BASE}/${employee.id}/${action}`).loginAs(as).withInertia().redirects(0)
}

const notifyCandidate = async (user: User) => {
  const notifications = await app.container.make(NotificationService)
  return notifications.notify({
    userId: user.id,
    type: NOTIFICATION_TYPES.STEP_UNLOCKED,
    title: 'Une étape est débloquée',
    meta: { href: '/dashboard/candidat' },
  })
}

test.group('Candidat archivé — connexion (#213)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => captureMails())

  test('archiver → connexion refusée avec un message → restaurer → connexion', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await followedCandidate()

    await act(client, advisor, employee, 'archive')
    const refused = await login(client, user.email)
    refused.assertFlashMessage('error', ARCHIVED_MESSAGE)
    refused.assertSessionMissing(SESSION_KEY)

    await act(client, advisor, employee, 'restore')
    const accepted = await login(client, user.email)
    accepted.assertFlashMissing('error')
    assert.equal(accepted.session(SESSION_KEY), user.id)
  })

  test('mauvais mot de passe : l’état archivé n’est pas révélé', async ({ client, assert }) => {
    const { user, employee } = await followedCandidate()
    await setArchived(employee)

    const response = await login(client, user.email, 'pas-le-bon-mot-de-passe')

    assert.notEqual(response.flashMessage('error'), ARCHIVED_MESSAGE)
    response.assertSessionMissing(SESSION_KEY)
  })

  test('session déjà ouverte : coupée à la requête suivante, puis rendue', async ({ client }) => {
    const { user, employee } = await followedCandidate()
    const open = await client.get('/dashboard/candidat').loginAs(user).withInertia().redirects(0)
    open.assertStatus(200)

    await setArchived(employee)
    const cut = await client.get('/dashboard/candidat').loginAs(user).withInertia().redirects(0)
    cut.assertHeader('location', '/auth/login')
    cut.assertFlashMessage('error', ARCHIVED_MESSAGE)
    cut.assertSessionMissing(SESSION_KEY)

    await employee.merge({ status: EMPLOYEES_STATUS.ACTIVE }).save()
    const back = await client.get('/dashboard/candidat').loginAs(user).withInertia().redirects(0)
    back.assertStatus(200)
  })

  test('canaux temps réel : flux et abonnement refusés', async ({ client }) => {
    const { user, employee } = await followedCandidate()
    await setArchived(employee)

    const subscribe = await client
      .post('/__transmit/subscribe')
      .loginAs(user)
      .json({ uid: 'test', channel: `users/${user.id}/notifications` })
      .redirects(0)
    subscribe.assertHeader('location', '/auth/login')

    // En second : accepté, le flux resterait ouvert et bloquerait le test.
    const events = await client.get('/__transmit/events?uid=test').loginAs(user).redirects(0)
    events.assertHeader('location', '/auth/login')
  })

  test('compte désactivé par ailleurs : la restauration ne le réactive pas', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await followedCandidate()
    await user.merge({ disabledAt: DateTime.now() }).save()

    await act(client, advisor, employee, 'archive')
    await act(client, advisor, employee, 'restore')

    await user.refresh()
    assert.isNotNull(user.disabledAt)
    const response = await login(client, user.email)
    assert.include(String(response.flashMessage('error')), 'désactivé')
    response.assertSessionMissing(SESSION_KEY)
  })

  test('le super admin ne peut pas prendre l’identité d’un candidat archivé', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await followedCandidate()
    await setArchived(employee)
    const superAdmin = await createSuperAdmin()

    const response = await client
      .post(`/auth/impersonate/${user.id}`)
      .loginAs(superAdmin)
      .withInertia()
      .redirects(0)

    response.assertFlashMessage('error', 'Impossible de prendre l’identité de ce compte.')
    assert.notEqual(response.session(SESSION_KEY), user.id)
  })
})

test.group('Candidat archivé — liens reçus par e-mail (#213)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => captureMails())

  const linkFor = (user: User, purpose: OnboardingTokenPurpose, newEmail?: string) =>
    OnboardingToken.createForUser(user.id, { purpose, newEmail })

  async function assertStillUsable(assert: Assert, token: OnboardingToken | PasswordResetToken) {
    await token.refresh()
    assert.isNull(token.usedAt)
  }

  test('lien d’activation : refusé sans être consommé, valable après restauration', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await followedCandidate({ onboarded: false })
    const token = await linkFor(user, ONBOARDING_TOKEN_PURPOSES.ACTIVATION)
    await setArchived(employee)
    const url = `/onboarding/${token.plainToken}`
    const body = { password: 'nouveau-mot-de-passe', password_confirmation: 'nouveau-mot-de-passe' }

    const page = await client.get(url).withInertia().redirects(0)
    const submit = await client.post(url).withInertia().form(body).redirects(0)

    for (const response of [page, submit]) {
      response.assertHeader('location', '/auth/login')
      response.assertFlashMessage('error', ARCHIVED_MESSAGE)
      response.assertSessionMissing(SESSION_KEY)
    }
    await assertStillUsable(assert, token)

    await act(client, advisor, employee, 'restore')
    const accepted = await client.post(url).withInertia().form(body).redirects(0)
    accepted.assertHeader('location', '/dashboard/candidat')
    assert.equal(accepted.session(SESSION_KEY), user.id)
  })

  test('mot de passe oublié : réponse habituelle, aucun e-mail envoyé', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await followedCandidate()
    await setArchived(employee)
    const ask = () =>
      client.post('/auth/forgot-password').withInertia().form({ email: user.email }).redirects(0)

    const archived = await ask()
    assert.lengthOf(outbox, 0)

    await employee.merge({ status: EMPLOYEES_STATUS.ACTIVE }).save()
    const restored = await ask()
    assert.lengthOf(outbox, 1)
    assert.equal(archived.flashMessage('success'), restored.flashMessage('success'))
  })

  test('lien de réinitialisation déjà reçu : refusé sans être consommé', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await followedCandidate()
    const token = await PasswordResetTokenFactory.merge({ userId: user.id }).create()
    await setArchived(employee)
    const url = `/auth/password-reset/${token.plainToken}`

    const page = await client.get(url).withInertia().redirects(0)
    page.assertHeader('location', '/auth/login')
    page.assertFlashMessage('error', ARCHIVED_MESSAGE)

    const submit = await client
      .post(url)
      .withInertia()
      .form({ password: 'nouveau-mot-de-passe', password_confirmation: 'nouveau-mot-de-passe' })
      .redirects(0)
    submit.assertFlashMessage('error', ARCHIVED_MESSAGE)

    await assertStillUsable(assert, token)
    const fresh = await User.findOrFail(user.id)
    assert.isTrue(await hash.verify(fresh.password, PASSWORD))
  })

  test('vérification et changement d’adresse : refusés sans être consommés', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await followedCandidate()
    await user.merge({ emailVerifiedAt: null }).save()
    const verification = await linkFor(user, ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION)
    const change = await linkFor(
      user,
      ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE,
      'nouvelle@example.com'
    )
    await setArchived(employee)

    for (const token of [verification, change]) {
      const response = await client
        .get(`/auth/verify-email/${token.plainToken}`)
        .withInertia()
        .redirects(0)
      response.assertHeader('location', '/auth/login')
      response.assertFlashMessage('error', ARCHIVED_MESSAGE)
      await assertStillUsable(assert, token)
    }
    const fresh = await User.findOrFail(user.id)
    assert.isNull(fresh.emailVerifiedAt)
    assert.equal(fresh.email, user.email)
  })

  test('renvoi d’invitation par le conseiller : refusé, aucun lien créé', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await followedCandidate({ onboarded: false })
    await setArchived(employee)

    const response = await act(client, advisor, employee, 'onboarding/resend')

    assert.include(String(response.flashMessage('error')), 'archivé')
    response.assertFlashMissing('success')
    assert.lengthOf(outbox, 0)
    assert.isNull(await OnboardingToken.findBy('userId', user.id))
  })

  test('super admin : ni invitation ni lien de mot de passe vers un candidat archivé', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await followedCandidate({ onboarded: false })
    await user.merge({ onboardingCompletedAt: null }).save()
    const token = await linkFor(user, ONBOARDING_TOKEN_PURPOSES.ACTIVATION)
    await setArchived(employee)
    const superAdmin = await createSuperAdmin()

    for (const url of [
      `${SUPER_ADMIN_PATHS.users}/${user.id}/resend-onboarding`,
      `/auth/reset-password/${user.id}`,
    ]) {
      const response = await client.post(url).loginAs(superAdmin).withInertia().redirects(0)
      assert.include(String(response.flashMessage('error')), 'archivé', url)
    }
    assert.lengthOf(outbox, 0)
    await assertStillUsable(assert, token)
  })
})

test.group('Candidat archivé — notifications (#213)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => captureMails())

  test('ni cloche ni e-mail ; tout reprend après la restauration', async ({ client, assert }) => {
    const { advisor, user, employee } = await followedCandidate()
    await setArchived(employee)

    assert.isNull(await notifyCandidate(user))
    assert.lengthOf(await Notification.query().where('userId', user.id), 0)
    assert.lengthOf(outbox, 0)

    await act(client, advisor, employee, 'restore')
    assert.isNotNull(await notifyCandidate(user))
    assert.lengthOf(outbox, 1)
  })

  test('e-mail déjà en file au moment de l’archivage : jamais envoyé', async ({ assert }) => {
    const { user, employee } = await followedCandidate()
    const notification = await notifyCandidate(user)
    outbox = []
    await setArchived(employee)

    await SendNotificationEmailJob.dispatch({ notificationId: notification!.id }).toQueue('default')

    assert.lengthOf(outbox, 0)
    // La notification reçue avant l'archivage attend le candidat à son retour.
    assert.lengthOf(await Notification.query().where('userId', user.id), 1)
  })
})

test.group('Candidat archivé — espace conseiller (#213)', (group) => {
  group.each.setup(() => truncateDb())

  test('absent de la barre latérale, présent dans la liste « Archivé » et par sa fiche', async ({
    client,
    assert,
  }) => {
    const { organization, advisor, employee } = await followedCandidate()
    const kept = await createCandidate({ organization, advisor })
    await setArchived(employee)
    const get = (url: string) => client.get(url).loginAs(advisor).withInertia()

    const home = assertPage(
      assert,
      await get(ADVISOR_UNARCHIVED_EMPLOYEES_PATH),
      'dashboard/conseiller/employees/List',
      ['pagination', 'sidebarEmployees']
    )
    const sidebar = home.sidebarEmployees as { items: Array<{ id: number }>; total: number }
    assert.deepEqual(
      sidebar.items.map(({ id }) => id),
      [kept.employee.id]
    )
    assert.equal(sidebar.total, 1)
    // Le lien « Voir les N candidats » mène à une liste du même total.
    assert.equal((home.pagination as { total: number }).total, sidebar.total)

    const list = assertPage(
      assert,
      await get(`${BASE}?status=${EMPLOYEES_STATUS.ARCHIVED}`),
      'dashboard/conseiller/employees/List',
      ['employees']
    )
    assert.deepEqual(
      (list.employees as Array<{ id: number }>).map(({ id }) => id),
      [employee.id]
    )
    const sheet = await get(`${BASE}/${employee.id}`)
    sheet.assertStatus(200)
  })
})

/**
 * Particulier : rien ne dit si l'archivage peut couper un accès acheté. On garde
 * le comportement d'avant #213 : la fiche s'archive, l'accès et les
 * notifications restent.
 */
test.group('Particulier archivé (#213)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => captureMails())

  async function archivedB2c(client: ApiClient, archivedBy: 'admin' | 'expert') {
    const expert = await createInHouseExpert()
    const candidate: CandidateActor = await createB2cCandidate({ paid: true, expert })
    await withPassword(candidate.user)
    const organization = await candidate.employee.related('organization').query().firstOrFail()
    const actor = archivedBy === 'expert' ? expert : await createAdmin(organization)
    await act(client, actor, candidate.employee, 'archive')
    await candidate.employee.refresh()
    return candidate
  }

  for (const actor of ['admin', 'expert'] as const) {
    test(`archivé par ${actor} de la plateforme : accès payé et notifications conservés`, async ({
      client,
      assert,
    }) => {
      const { user, employee } = await archivedB2c(client, actor)
      assert.equal(employee.status, EMPLOYEES_STATUS.ARCHIVED)

      const response = await login(client, user.email)
      assert.equal(response.session(SESSION_KEY), user.id)
      const home = await client.get('/dashboard/candidat').loginAs(user).withInertia().redirects(0)
      home.assertStatus(200)
      assert.isNotNull(await notifyCandidate(user))
      assert.lengthOf(outbox, 1)
    })
  }
})
