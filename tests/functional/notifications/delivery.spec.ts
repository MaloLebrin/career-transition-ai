import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import SendNotificationEmailJob from '#jobs/send_notification_email_job'
import type Employee from '#models/employee'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import Notification from '#models/notification'
import User from '#models/user'
import { MailService } from '#services/mail/mail_service'
import type { MailMessage } from '#services/mail/types'
import {
  EXERCICE_RESULTS_TYPES,
  exerciceResultStatusValues,
  type ExerciceResultType,
} from '#shared/constants/exercises'
import { NOTIFICATION_TYPES, type NotificationType } from '#shared/constants/notifications'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
} from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { truncateDb } from '#tests/utils/db'
import { withEnv } from '#tests/utils/env'
import { restoreAiProvider, swapFakeAiProvider } from '#tests/support/fake_ai_provider'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/**
 * Remise des notifications de bout en bout (#221) : une action réelle du
 * candidat ou de l'équipe, puis ce que chaque destinataire reçoit (cloche et
 * e-mail) et la page que son lien ouvre. Queue `sync` : les jobs d'analyse et
 * d'e-mail tournent dans le test.
 */
const TEAM_TYPES: NotificationType[] = [
  NOTIFICATION_TYPES.EXERCISE_COMPLETED,
  NOTIFICATION_TYPES.AI_SYNTHESIS_READY,
  NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED,
]

/** Messages remis au fournisseur d'e-mail pendant un test. */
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

async function unlockExercise(employee: Employee, exerciseType: ExerciceResultType) {
  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    advisorId: employee.advisorId,
    isLocked: false,
    completed: false,
  }).create()
  await SupportPlanStepExerciseFactory.merge({ supportPlanStepId: step.id, exerciseType }).create()
}

async function completeExercise(client: ApiClient, user: User, type: ExerciceResultType) {
  return client
    .post(`/dashboard/candidat/exercises/${type}/result`)
    .loginAs(user)
    .json({
      type,
      status: exerciceResultStatusValues.COMPLETED,
      date: '2026-01-15',
      duration: 420,
      data: { foo: 'bar' },
      plan: [],
    })
    .redirects(0)
}

const notificationsOf = (userId: number) =>
  Notification.query().where('userId', userId).orderBy('id')

const hrefOf = (notification: Notification) => (notification.meta as { href?: string } | null)?.href

test.group('Notifications — équipe (#221)', (group) => {
  group.each.setup(() => {
    swapFakeAiProvider()
    return () => restoreAiProvider()
  })
  group.each.setup(() => truncateDb())
  group.each.setup(() => captureMails())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('ni nom ni e-mail du candidat, un lien qui s’ouvre, un libellé d’exercice', async ({
    client,
    assert,
  }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    await employee.merge({ name: 'Zéphyrine Quillonvert' }).save()
    await unlockExercise(employee, EXERCICE_RESULTS_TYPES.LIFE_CURVE)
    await EmployeeSynthesisFactory.merge({
      organizationId: organization.id,
      employeeId: employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    }).create()

    await completeExercise(client, user, EXERCICE_RESULTS_TYPES.LIFE_CURVE)
    const pdf = await client
      .post(`/dashboard/conseiller/employees/${employee.id}/synthesis/pdf`)
      .loginAs(advisor)
      .withInertia()
      .redirects(0)
    pdf.assertStatus(302)

    const received = await notificationsOf(advisor.id)
    assert.sameMembers(
      received.map((row) => row.type),
      TEAM_TYPES
    )
    const mails = outbox.filter((mail) => mail.to.email === advisor.email)
    assert.lengthOf(mails, TEAM_TYPES.length)
    const everything = JSON.stringify([
      received.map(({ title, body, meta }) => ({ title, body, meta })),
      mails.map(({ subject, text }) => ({ subject, text })),
    ])
    for (const leak of ['Zéphyrine', 'Zephyrine', 'Quillonvert', employee.email!]) {
      assert.notInclude(everything, leak)
    }
    assert.include(everything, `#${employee.id}`)
    const texts = received.map((row) => `${row.title} ${row.body}`).join('\n')
    assert.include(texts, 'La courbe de vie')
    assert.notInclude(texts, 'life_curve')

    for (const notification of received) {
      const href = hrefOf(notification)
      assert.isString(href, `${notification.type} : lien attendu`)
      const page = await client.get(href!).loginAs(advisor).withInertia().redirects(0)
      page.assertStatus(200)
      assert.isTrue(
        mails.some((mail) => mail.text?.includes(`http`) && mail.text.includes(href!)),
        `${notification.type} : lien dans l'e-mail`
      )
    }
  }).timeout(30_000)

  for (const [label, change] of Object.entries({
    'sans conseiller': { advisorId: null },
    'conseiller désactivé': { disabledAt: DateTime.now() },
    'conseiller supprimé': { deletedAt: DateTime.now() },
  })) {
    test(`${label} : les admins actifs du cabinet sont prévenus, eux seuls`, async ({
      client,
      assert,
    }) => {
      const organization = await createOrganization()
      const advisor = await createAdvisor(organization)
      const admin = await createAdmin(organization)
      const disabledAdmin = await createAdmin(organization)
      await disabledAdmin.merge({ disabledAt: DateTime.now() }).save()
      const colleague = await createAdvisor(organization)
      const foreignAdmin = await createAdmin()
      const { user, employee } = await createCandidate({ organization, advisor })
      if ('advisorId' in change) await employee.merge(change).save()
      else await advisor.merge(change).save()
      await unlockExercise(employee, EXERCICE_RESULTS_TYPES.VALUES)

      await completeExercise(client, user, EXERCICE_RESULTS_TYPES.VALUES)

      const rows = await Notification.query().whereIn('type', TEAM_TYPES)
      assert.sameDeepMembers(
        rows.map(({ userId, type }) => ({ userId, type })),
        [
          { userId: admin.id, type: NOTIFICATION_TYPES.EXERCISE_COMPLETED },
          { userId: admin.id, type: NOTIFICATION_TYPES.AI_SYNTHESIS_READY },
        ]
      )
      for (const idle of [advisor, disabledAdmin, colleague, foreignAdmin]) {
        assert.lengthOf(await notificationsOf(idle.id), 0)
      }
      const page = await client.get(hrefOf(rows[0])!).loginAs(admin).withInertia().redirects(0)
      page.assertStatus(200)
    })
  }

  test('particulier : expert désactivé → admins de la plateforme ; sans expert → personne', async ({
    client,
    assert,
  }) => {
    const platformAdmin = await createAdmin(await createPlatformOrganization())
    const clientAdmin = await createAdmin()
    const expert = await createInHouseExpert()
    await expert.merge({ disabledAt: DateTime.now() }).save()
    const followed = await createB2cCandidate({ expert })
    const alone = await createB2cCandidate()

    await completeExercise(client, alone.user, EXERCICE_RESULTS_TYPES.MOTIVATION)
    assert.lengthOf(await Notification.query().whereIn('type', TEAM_TYPES), 0)

    await completeExercise(client, followed.user, EXERCICE_RESULTS_TYPES.MOTIVATION)
    const rows = await Notification.query().whereIn('type', TEAM_TYPES)
    assert.lengthOf(rows, 2)
    assert.isTrue(rows.every((row) => row.userId === platformAdmin.id))
    assert.lengthOf(await notificationsOf(clientAdmin.id), 0)
  })

  test('demande d’effacement : la commande pour le super admin seulement, un lien pour chacun', async ({
    client,
    assert,
  }) => {
    const superAdmin = await createSuperAdmin()
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user } = await createCandidate({ organization, advisor })

    await client.post('/dashboard/candidat/data/erasure-request').loginAs(user).redirects(0)

    const [forSuperAdmin] = await notificationsOf(superAdmin.id)
    const [forAdvisor] = await notificationsOf(advisor.id)
    assert.include(forSuperAdmin.body, 'candidate:purge')
    assert.notMatch(`${forAdvisor.title} ${forAdvisor.body}`, /node ace|candidate:purge|docs\//)
    for (const [recipient, notification] of [
      [superAdmin, forSuperAdmin],
      [advisor, forAdvisor],
    ] as const) {
      const page = await client
        .get(hrefOf(notification) ?? '/lien-absent')
        .loginAs(recipient)
        .withInertia()
        .redirects(0)
      page.assertStatus(200)
    }
  })
})

test.group('Notifications — analyse IA et candidat (#221)', (group) => {
  group.each.setup(() => {
    swapFakeAiProvider()
    return () => restoreAiProvider()
  })
  group.each.setup(() => truncateDb())
  group.each.setup(() => captureMails())

  test('candidat B2B : prévenu quand il peut lire l’analyse, le lien l’affiche', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    await unlockExercise(employee, EXERCICE_RESULTS_TYPES.VALUES)

    const saved = await completeExercise(client, user, EXERCICE_RESULTS_TYPES.VALUES)
    saved.assertFlashMessage(
      'success',
      "Exercice « Recherche de Valeurs » enregistré. L'analyse IA se prépare en arrière-plan."
    )

    const [notification] = await notificationsOf(user.id)
    assert.equal(notification?.type, NOTIFICATION_TYPES.AI_ANALYSIS_READY_CANDIDATE)
    assert.include(notification.body, 'Recherche de Valeurs')
    const page = await client.get(hrefOf(notification)!).loginAs(user).withInertia().redirects(0)
    page.assertStatus(200)
    const { employee: shown } = page.body().props as {
      employee: { exercises: Array<{ type: string; qualitativeAnalysis: string | null }> }
    }
    assert.isNotEmpty(shown.exercises.find(({ type }) => type === 'values')?.qualitativeAnalysis)
  })

  test('candidat B2B : exercice saisi par le conseiller hors plan ouvert, pas de notification', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    const { user, employee } = await createCandidate({
      organization: await advisor.related('organization').query().firstOrFail(),
      advisor,
    })

    const type = EXERCICE_RESULTS_TYPES.VALUES
    const saved = await client
      .post(`/dashboard/conseiller/employees/${employee.id}/exercises/${type}/result`)
      .loginAs(advisor)
      .json({
        type,
        status: exerciceResultStatusValues.COMPLETED,
        date: '2026-01-15',
        duration: 1,
        data: { foo: 'bar' },
        plan: [],
      })
      .redirects(0)

    saved.assertStatus(302)
    assert.lengthOf(await notificationsOf(user.id), 0)
  })

  test('particulier gratuit : exercice refait, aucune analyse annoncée', async ({
    client,
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const type = EXERCICE_RESULTS_TYPES.MOTIVATION

    const first = await completeExercise(client, user, type)
    const second = await completeExercise(client, user, type)

    first.assertFlashMessage(
      'success',
      "Exercice « Analyse Motivations » enregistré. L'analyse IA se prépare en arrière-plan."
    )
    second.assertFlashMessage('success', 'Exercice « Analyse Motivations » enregistré.')
    assert.lengthOf(await notificationsOf(user.id), 1)
  })
})

test.group('Notifications — e-mail (#221)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => captureMails())

  const pending = (userId: number, meta: Record<string, unknown> | null = null) =>
    Notification.create({
      userId,
      type: NOTIFICATION_TYPES.EXERCISE_COMPLETED,
      status: 'unread',
      title: 'Exercice terminé',
      body: null,
      meta,
    })

  const send = (notificationId: number) =>
    SendNotificationEmailJob.dispatch({ notificationId }).toQueue('default')

  for (const [label, change] of Object.entries({
    désactivé: { disabledAt: DateTime.now() },
    supprimé: { deletedAt: DateTime.now() },
  })) {
    test(`compte ${label} entre la notification et l’envoi : aucun e-mail`, async ({ assert }) => {
      const advisor = await createAdvisor()
      const notification = await pending(advisor.id)
      await advisor.merge(change).save()

      await send(notification.id)

      assert.lengthOf(outbox, 0)
    })
  }

  test('notification effacée avant l’envoi : ignorée sans échec', async ({ assert }) => {
    await assert.doesNotReject(() => send(999_999))
    assert.lengthOf(outbox, 0)
  })

  test('lien absolu construit depuis APP_URL ; ancienne notification sans lien envoyée telle quelle', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const linked = await pending(advisor.id, { href: '/dashboard/conseiller/employees/12' })
    const legacy = await pending(advisor.id, { employeeId: 12 })

    await withEnv({ APP_URL: 'https://app.example.test' }, async () => {
      await send(linked.id)
      await send(legacy.id)
    })

    assert.include(outbox[0].text, 'https://app.example.test/dashboard/conseiller/employees/12')
    assert.equal(outbox[1].text, 'Exercice terminé')
  })
})
