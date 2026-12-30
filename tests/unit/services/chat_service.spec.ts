import { ChatConversationFactory } from '#database/factories/chat_conversation_factory'
import { ChatMessageFactory } from '#database/factories/chat_message_factory'
import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import {
  ChatConversationFollowsRecordError,
  ChatConversationNotFoundError,
  ChatForbiddenError,
  ChatMessageEmptyError,
} from '#exceptions/chat_errors'
import { ExpertNotEligibleError } from '#exceptions/expert_request_errors'
import ChatConversation from '#models/chat_conversation'
import ChatMessage from '#models/chat_message'
import Notification from '#models/notification'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { ChatService } from '#services/chat_service'
import { NotificationService } from '#services/notification_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { PlatformTeamService } from '#services/platform_team_service'
import { SuperAdminUsersService } from '#services/super_admin_users_service'
import {
  CHAT_ASSIGNMENTS,
  CHAT_AUTHOR_ROLES,
  CHAT_PAGE_SIZE,
  chatChannel,
} from '#shared/constants/chat'
import { NOTIFICATION_STATUSES, NOTIFICATION_TYPES } from '#shared/constants/notifications'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createPlatformOrganization,
  createUser,
} from '#tests/support/actors'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/** Écrit la notification sans mettre l'e-mail en file (le job tourne en `sync` et ralentit chaque envoi). */
class RowOnlyNotificationService extends NotificationService {
  async notify(input: Parameters<NotificationService['notify']>[0]) {
    return Notification.create({
      userId: input.userId,
      type: input.type,
      status: NOTIFICATION_STATUSES.UNREAD,
      title: input.title,
      body: input.body ?? null,
      meta: input.meta ?? null,
    })
  }
}

function makeService() {
  const platform = new PlatformOrganizationService()
  const team = new PlatformTeamService(
    platform,
    new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)
  )
  return new ChatService(
    team,
    platform,
    new CandidateNotificationsService(new RowOnlyNotificationService())
  )
}

test.group('ChatService — candidat', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('crée la conversation à la première visite, une seule par candidat', async ({ assert }) => {
    const service = makeService()
    const { user, employee } = await createB2cCandidate()

    const first = await service.conversationForCandidate(user)
    const second = await service.conversationForCandidate(user)

    assert.equal(first.id, second.id)
    assert.equal(first.employeeId, employee.id)
    assert.isNotOk(first.assignedExpertUserId)
  })

  test('refuse un compte sans fiche candidat', async ({ assert }) => {
    const advisor = await createAdvisor()
    await assert.rejects(
      () => makeService().conversationForCandidate(advisor),
      CandidateProfileNotFoundError
    )
  })

  test('B2C non payé et B2B peuvent écrire : message persisté, conversation à jour', async ({
    assert,
  }) => {
    const service = makeService()
    for (const actor of [await createB2cCandidate(), await createCandidate()]) {
      const message = await service.sendAsCandidate(actor.user, { body: '  Bonjour  ' })
      const conversation = await service.conversationForCandidate(actor.user)

      assert.equal(message.body, 'Bonjour')
      assert.equal(message.authorRole, CHAT_AUTHOR_ROLES.CANDIDATE)
      assert.equal(message.authorUserId, actor.user.id)
      assert.isNotNull(conversation.lastMessageAt)
      assert.isNotNull(conversation.candidateLastReadAt)
    }
  })

  test('refuse un message vide une fois nettoyé', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    await assert.rejects(
      () => makeService().sendAsCandidate(user, { body: '   ' }),
      ChatMessageEmptyError
    )
  })

  test('page : derniers messages, curseur before, hasMore', async ({ assert }) => {
    const service = makeService()
    const { user } = await createB2cCandidate()
    const conversation = await service.conversationForCandidate(user)
    for (let i = 1; i <= CHAT_PAGE_SIZE + 5; i++) {
      await ChatMessageFactory.merge({
        conversationId: conversation.id,
        authorUserId: user.id,
        body: `m${i}`,
      }).create()
    }

    const page = await service.candidatePage(user)
    assert.lengthOf(page.messages, CHAT_PAGE_SIZE)
    assert.isTrue(page.hasMore)
    assert.equal(page.messages.at(-1)!.body, `m${CHAT_PAGE_SIZE + 5}`)
    assert.isBelow(page.messages[0].id, page.messages[1].id)
    assert.equal(page.conversation.channel, chatChannel(conversation.id))
    assert.isNull(page.conversation.expert)

    const older = await service.candidatePage(user, page.messages[0].id)
    assert.lengthOf(older.messages, 5)
    assert.isFalse(older.hasMore)
  })

  test('non lus : réponses de l’expert depuis la dernière lecture, remis à zéro par markRead', async ({
    assert,
  }) => {
    const service = makeService()
    const expert = await createInHouseExpert()
    const { user } = await createB2cCandidate({ expert })
    const conversation = await service.conversationForCandidate(user)
    await ChatMessageFactory.apply('fromExpert')
      .merge({ conversationId: conversation.id, authorUserId: expert.id })
      .create()

    const before = await service.candidatePage(user)
    assert.equal(before.conversation.unreadCount, 1)
    assert.equal(before.conversation.expert?.name, expert.name)

    await service.markReadAsCandidate(user)
    const after = await service.candidatePage(user)
    assert.equal(after.conversation.unreadCount, 0)
  })

  test('notifie l’expert responsable, une seule fois tant que non lu, sans nom de candidat', async ({
    assert,
  }) => {
    const service = makeService()
    const expert = await createInHouseExpert()
    const { user, employee } = await createB2cCandidate({ expert })

    await service.sendAsCandidate(user, { body: 'Un' })
    await service.sendAsCandidate(user, { body: 'Deux' })

    const notifications = await Notification.query().where('userId', expert.id)
    assert.lengthOf(notifications, 1)
    assert.equal(notifications[0].type, NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED)
    assert.include(notifications[0].title, `#${employee.id}`)
    assert.notInclude(`${notifications[0].title} ${notifications[0].body}`, user.name ?? '§')

    notifications[0].status = NOTIFICATION_STATUSES.READ
    await notifications[0].save()
    await service.sendAsCandidate(user, { body: 'Trois' })
    assert.lengthOf(await Notification.query().where('userId', expert.id), 2)
  })

  test('sans expert : toute l’équipe de la plateforme est prévenue, pas les cabinets clients', async ({
    assert,
  }) => {
    const service = makeService()
    const expert = await createInHouseExpert()
    const other = await createInHouseExpert()
    const cabinetAdvisor = await createAdvisor()
    const { user } = await createB2cCandidate()

    await service.sendAsCandidate(user, { body: 'Bonjour' })

    const rows = await Notification.query().select('userId')
    const recipients = rows.map((n) => n.userId).sort()
    assert.deepEqual(recipients, [expert.id, other.id].sort())
    assert.notInclude(recipients, cabinetAdvisor.id)
  })
})

test.group('ChatService — équipe d’experts', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function conversationOf(
    candidate: Awaited<ReturnType<typeof createB2cCandidate>>,
    assignedExpertUserId: number | null = null
  ) {
    const conversation = await ChatConversationFactory.apply('active')
      .merge({ employeeId: candidate.employee.id, assignedExpertUserId })
      .create()
    await ChatMessageFactory.merge({
      conversationId: conversation.id,
      authorUserId: candidate.user.id,
      body: 'Bonjour, besoin d’aide',
    }).create()
    return conversation
  }

  test('file : sa conversation, celles de la file ; pas celle d’un autre expert ni les vides', async ({
    assert,
  }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const other = await createInHouseExpert()
    const mine = await conversationOf(await createB2cCandidate({ expert: me }))
    const queued = await conversationOf(await createB2cCandidate())
    const theirs = await conversationOf(await createB2cCandidate({ expert: other }))
    const claimed = await conversationOf(await createB2cCandidate(), other.id)
    const empty = await createB2cCandidate()
    await ChatConversationFactory.merge({ employeeId: empty.employee.id }).create()

    const list = await service.listForExpert(me)

    assert.sameMembers(
      list.map((c) => c.id),
      [mine.id, queued.id]
    )
    assert.equal(list[0].id, queued.id, 'la file passe avant')
    assert.equal(list[0].assignment, CHAT_ASSIGNMENTS.QUEUE)
    assert.equal(list.find((c) => c.id === mine.id)!.assignment, CHAT_ASSIGNMENTS.ME)
    assert.notInclude(
      list.map((c) => c.id),
      theirs.id
    )
    assert.notInclude(
      list.map((c) => c.id),
      claimed.id
    )
    assert.match(list[0].candidateLabel, /^Candidat #\d+$/)
    assert.equal(list[0].lastMessagePreview, 'Bonjour, besoin d’aide')
    assert.equal(list[0].unreadCount, 1)
  })

  test('l’admin de la plateforme voit toutes les conversations', async ({ assert }) => {
    const service = makeService()
    const platform = await createPlatformOrganization()
    const admin = await createAdmin(platform)
    const other = await createInHouseExpert()
    await conversationOf(await createB2cCandidate({ expert: other }))
    await conversationOf(await createB2cCandidate())

    const list = await service.listForExpert(admin)
    assert.lengthOf(list, 2)
    assert.includeMembers(
      list.map((c) => c.assignment),
      [CHAT_ASSIGNMENTS.OTHER]
    )
  })

  test('un candidat B2B (conseiller de cabinet) est dans la file de la plateforme', async ({
    assert,
  }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const cabinetAdvisor = await createAdvisor()
    const b2b = await createCandidate({ advisor: cabinetAdvisor })
    const conversation = await ChatConversationFactory.apply('active')
      .merge({ employeeId: b2b.employee.id })
      .create()

    const list = await service.listForExpert(me)
    assert.equal(list.find((c) => c.id === conversation.id)?.assignment, CHAT_ASSIGNMENTS.QUEUE)
  })

  test('403 hors équipe de la plateforme, 404 sur la conversation d’un autre expert', async ({
    assert,
  }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const other = await createInHouseExpert()
    const theirs = await conversationOf(await createB2cCandidate({ expert: other }))
    const cabinetAdvisor = await createAdvisor()
    const queued = await conversationOf(await createB2cCandidate())

    await assert.rejects(() => service.listForExpert(cabinetAdvisor), ChatForbiddenError)
    await assert.rejects(() => service.expertPage(cabinetAdvisor, queued.id), ChatForbiddenError)
    await assert.rejects(() => service.expertPage(me, theirs.id), ChatConversationNotFoundError)
    await assert.rejects(
      () => service.sendAsExpert(me, theirs.id, { body: 'x' }),
      ChatConversationNotFoundError
    )
    await assert.rejects(() => service.claim(me, theirs.id), ChatConversationNotFoundError)
    await assert.rejects(
      () => service.markReadAsExpert(me, theirs.id),
      ChatConversationNotFoundError
    )
    await assert.rejects(() => service.expertPage(me, 999999), ChatConversationNotFoundError)
  })

  test('claim : pose l’expert, idempotent pour lui, 404 pour un autre ensuite', async ({
    assert,
  }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const other = await createInHouseExpert()
    const queued = await conversationOf(await createB2cCandidate())

    const claimed = await service.claim(me, queued.id)
    assert.equal(claimed.assignedExpertUserId, me.id)
    await service.claim(me, queued.id)
    await assert.rejects(() => service.claim(other, queued.id), ChatConversationNotFoundError)
    assert.lengthOf(await service.listForExpert(other), 0)
  })

  test('répondre depuis la file prend la conversation et notifie le candidat', async ({
    assert,
  }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const candidate = await createB2cCandidate()
    const queued = await conversationOf(candidate)

    const message = await service.sendAsExpert(me, queued.id, { body: ' Bonjour ! ' })

    assert.equal(message.authorRole, CHAT_AUTHOR_ROLES.EXPERT)
    assert.equal(message.body, 'Bonjour !')
    await queued.refresh()
    assert.equal(queued.assignedExpertUserId, me.id)
    const [notification] = await Notification.query().where('userId', candidate.user.id)
    assert.equal(notification.type, NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED)
  })

  test('l’expert assigné par la fiche prime sur la prise en charge', async ({ assert }) => {
    const service = makeService()
    const taker = await createInHouseExpert()
    const assigned = await createInHouseExpert()
    const candidate = await createB2cCandidate({ expert: assigned })
    await conversationOf(candidate, taker.id)

    assert.lengthOf(await service.listForExpert(taker), 0)
    assert.lengthOf(await service.listForExpert(assigned), 1)
  })

  test('markReadAsExpert remet les non lus à zéro', async ({ assert }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const queued = await conversationOf(await createB2cCandidate())

    const before = await service.expertPage(me, queued.id)
    assert.equal(before.conversation.unreadCount, 1)
    await service.markReadAsExpert(me, queued.id)
    const after = await service.expertPage(me, queued.id)
    assert.equal(after.conversation.unreadCount, 0)
    const stored = await ChatConversation.findOrFail(queued.id)
    assert.isNotNull(stored.expertLastReadAt)
  })

  test('une fiche supprimée disparaît de la file', async ({ assert }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const candidate = await createB2cCandidate()
    await conversationOf(candidate)
    candidate.employee.deletedAt = DateTime.now()
    await candidate.employee.save()

    assert.lengthOf(await service.listForExpert(me), 0)
  })

  test('canSubscribe suit les règles d’accès du canal', async ({ assert }) => {
    const service = makeService()
    const me = await createInHouseExpert()
    const other = await createInHouseExpert()
    const cabinetAdvisor = await createAdvisor()
    const platform = await createPlatformOrganization()
    const superAdmin = await createUser(USERS_ROLES.SUPER_ADMIN, platform)
    const candidate = await createB2cCandidate({ expert: me })
    const stranger = await createB2cCandidate()
    const conversation = await conversationOf(candidate)

    assert.isTrue(await service.canSubscribe(candidate.user, conversation.id))
    assert.isTrue(await service.canSubscribe(me, conversation.id))
    assert.isTrue(await service.canSubscribe(superAdmin, conversation.id))
    assert.isFalse(await service.canSubscribe(other, conversation.id))
    assert.isFalse(await service.canSubscribe(stranger.user, conversation.id))
    assert.isFalse(await service.canSubscribe(cabinetAdvisor, conversation.id))
    assert.isFalse(await service.canSubscribe(null, conversation.id))
    assert.isFalse(await service.canSubscribe(me, 999999))
    assert.isFalse(await service.canSubscribe(me, Number.NaN))
  })

  test('messages purgés avec la fiche candidat (CASCADE)', async ({ assert }) => {
    const candidate = await createB2cCandidate()
    const conversation = await conversationOf(candidate)
    await candidate.employee.delete()

    assert.isNull(await ChatConversation.find(conversation.id))
    assert.lengthOf(await ChatMessage.query().where('conversationId', conversation.id), 0)
  })
})

/** Expert inactif (#216) : désactivé, supprimé ou sorti des rôles de l'équipe. */
test.group('ChatService — expert désactivé ou supprimé (#216)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function conversationOf(
    candidate: Awaited<ReturnType<typeof createB2cCandidate>>,
    assignedExpertUserId: number | null = null
  ) {
    const conversation = await ChatConversationFactory.apply('active')
      .merge({ employeeId: candidate.employee.id, assignedExpertUserId })
      .create()
    await ChatMessageFactory.merge({
      conversationId: conversation.id,
      authorUserId: candidate.user.id,
      body: 'Bonjour',
    }).create()
    return conversation
  }

  const INACTIVE = {
    'désactivé': { disabledAt: DateTime.now() },
    'supprimé': { deletedAt: DateTime.now() },
    'rôle hors équipe': { role: USERS_ROLES.EMPLOYEE },
  }

  for (const [label, change] of Object.entries(INACTIVE)) {
    test(`expert ${label} : ses conversations (fiche ou prise) sont dans la file et se reprennent`, async ({
      assert,
    }) => {
      const service = makeService()
      const gone = await createInHouseExpert()
      const me = await createInHouseExpert()
      const byRecord = await conversationOf(await createB2cCandidate({ expert: gone }))
      const byClaim = await conversationOf(await createB2cCandidate(), gone.id)
      await gone.merge(change).save()

      const list = await service.listForExpert(me)
      assert.sameMembers(
        list.map((c) => c.id),
        [byRecord.id, byClaim.id]
      )
      assert.isTrue(list.every((c) => c.assignment === CHAT_ASSIGNMENTS.QUEUE))

      // Attribution restée en base d'avant #216 : elle ne bloque plus la prise.
      await service.claim(me, byClaim.id)
      await service.sendAsExpert(me, byRecord.id, { body: 'Je reprends votre dossier' })
      await byClaim.refresh()
      await byRecord.refresh()
      assert.equal(byClaim.assignedExpertUserId, me.id)
      assert.equal(byRecord.assignedExpertUserId, me.id)
    })
  }

  test('expert désactivé : ni notifié ni affiché, l’équipe active est prévenue', async ({
    assert,
  }) => {
    const service = makeService()
    const gone = await createInHouseExpert()
    const me = await createInHouseExpert()
    const candidate = await createB2cCandidate({ expert: gone })
    await gone.merge({ disabledAt: DateTime.now() }).save()

    await service.sendAsCandidate(candidate.user, { body: 'Quelqu’un ?' })

    const rows = await Notification.query().select('userId')
    assert.deepEqual(
      rows.map((n) => n.userId),
      [me.id]
    )
    const page = await service.candidatePage(candidate.user)
    assert.isNull(page.conversation.expert)
  })

  test('expert désactivé : plus d’accès au service ni au canal ; la file s’ouvre à l’équipe', async ({
    assert,
  }) => {
    const service = makeService()
    const gone = await createInHouseExpert()
    const me = await createInHouseExpert()
    const admin = await createAdmin(await createPlatformOrganization())
    const conversation = await conversationOf(await createB2cCandidate({ expert: gone }))
    assert.isTrue(await service.canSubscribe(gone, conversation.id))
    assert.isFalse(await service.canSubscribe(me, conversation.id))

    await gone.merge({ disabledAt: DateTime.now() }).save()
    assert.isFalse(await service.canSubscribe(gone, conversation.id))
    assert.isTrue(await service.canSubscribe(me, conversation.id))
    await assert.rejects(() => service.listForExpert(gone), ChatForbiddenError)

    await admin.merge({ disabledAt: DateTime.now() }).save()
    assert.isFalse(await service.canSubscribe(admin, conversation.id))
  })

  test('compte supprimé en base : la conversation prise revient dans la file', async ({
    assert,
  }) => {
    const service = makeService()
    const gone = await createInHouseExpert()
    const me = await createInHouseExpert()
    const byClaim = await conversationOf(await createB2cCandidate(), gone.id)
    const byRecord = await conversationOf(await createB2cCandidate({ expert: gone }))
    await gone.delete()

    const list = await service.listForExpert(me)
    assert.sameMembers(
      list.map((c) => c.id),
      [byClaim.id, byRecord.id]
    )
    assert.isTrue(list.every((c) => c.assignment === CHAT_ASSIGNMENTS.QUEUE))
  })

  test('expert réactivé : la fiche prime de nouveau, l’information n’a pas été perdue', async ({
    assert,
  }) => {
    const service = makeService()
    const back = await createInHouseExpert()
    const cover = await createInHouseExpert()
    const conversation = await conversationOf(await createB2cCandidate({ expert: back }))
    await back.merge({ disabledAt: DateTime.now() }).save()
    await service.claim(cover, conversation.id)
    assert.lengthOf(await service.listForExpert(cover), 1)

    await back.merge({ disabledAt: null }).save()

    assert.lengthOf(await service.listForExpert(back), 1)
    assert.lengthOf(await service.listForExpert(cover), 0)
  })
})

test.group('ChatService — libérer et transférer (#216)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function setup(options: { followedBy?: 'holder' } = {}) {
    const service = makeService()
    const admin = await createAdmin(await createPlatformOrganization())
    const holder = await createInHouseExpert()
    const target = await createInHouseExpert()
    const candidate = await createB2cCandidate(options.followedBy ? { expert: holder } : {})
    const conversation = await ChatConversationFactory.apply('active')
      .merge({
        employeeId: candidate.employee.id,
        assignedExpertUserId: options.followedBy ? null : holder.id,
      })
      .create()
    await ChatMessageFactory.merge({
      conversationId: conversation.id,
      authorUserId: candidate.user.id,
      body: 'Bonjour',
    }).create()
    return { service, admin, holder, target, candidate, conversation }
  }

  test('actions proposées à l’admin seulement, vers les experts éligibles', async ({ assert }) => {
    const { service, admin, holder, target, conversation } = await setup()
    const disabled = await createInHouseExpert()
    await disabled.merge({ disabledAt: DateTime.now() }).save()

    const { management } = await service.expertPage(admin, conversation.id)
    assert.equal(management?.expertName, holder.name)
    assert.isTrue(management?.canRelease)
    assert.isFalse(management?.movesRecord)
    assert.sameMembers(
      management!.targets.map((t) => t.id),
      [admin.id, target.id]
    )
    const asHolder = await service.expertPage(holder, conversation.id)
    assert.isNull(asHolder.management)
  })

  test('libérer : la conversation prise revient dans la file, sans effet si elle y est', async ({
    assert,
  }) => {
    const { service, admin, holder, target, conversation } = await setup()

    await service.release(admin, conversation.id)
    await service.release(admin, conversation.id)

    await conversation.refresh()
    assert.isNull(conversation.assignedExpertUserId)
    const asTarget = await service.expertPage(target, conversation.id)
    assert.equal(asTarget.conversation.assignment, CHAT_ASSIGNMENTS.QUEUE)
    const asAdmin = await service.expertPage(admin, conversation.id)
    assert.isFalse(asAdmin.management?.canRelease)
    assert.lengthOf(await service.listForExpert(holder), 1)
  })

  test('libérer est refusé quand l’expert de la fiche est actif', async ({ assert }) => {
    const { service, admin, holder, conversation } = await setup({ followedBy: 'holder' })

    const { management } = await service.expertPage(admin, conversation.id)
    assert.isFalse(management?.canRelease)
    await assert.rejects(
      () => service.release(admin, conversation.id),
      ChatConversationFollowsRecordError
    )
    assert.lengthOf(await service.listForExpert(holder), 1)
  })

  test('transférer une conversation prise : la fiche sans expert n’est pas touchée', async ({
    assert,
  }) => {
    const { service, admin, holder, target, candidate, conversation } = await setup()

    await service.transfer(admin, conversation.id, target.id)

    await candidate.employee.refresh()
    assert.isNull(candidate.employee.advisorId)
    assert.lengthOf(await service.listForExpert(target), 1)
    assert.lengthOf(await service.listForExpert(holder), 0)
    const [notification] = await Notification.query().where('userId', target.id)
    assert.equal(notification.type, NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED)
  })

  test('transférer un candidat suivi : la fiche suit, même si son expert est désactivé puis réactivé', async ({
    assert,
  }) => {
    const { service, admin, holder, target, candidate, conversation } = await setup({
      followedBy: 'holder',
    })
    await holder.merge({ disabledAt: DateTime.now() }).save()
    const { management } = await service.expertPage(admin, conversation.id)
    assert.isTrue(management?.movesRecord)

    await service.transfer(admin, conversation.id, target.id)
    await holder.merge({ disabledAt: null }).save()

    await candidate.employee.refresh()
    assert.equal(candidate.employee.advisorId, target.id)
    assert.lengthOf(await service.listForExpert(holder), 0)
    assert.lengthOf(await service.listForExpert(target), 1)
    const notifications = await Notification.query().where('userId', target.id)
    assert.sameMembers(
      notifications.map((n) => n.type),
      [NOTIFICATION_TYPES.CANDIDATE_ASSIGNED, NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED]
    )
  })

  test('candidat d’un cabinet : le transfert ne change pas son conseiller', async ({ assert }) => {
    const { service, admin, target } = await setup()
    const cabinetAdvisor = await createAdvisor()
    const { employee } = await createCandidate({ advisor: cabinetAdvisor })
    const conversation = await ChatConversationFactory.apply('active')
      .merge({ employeeId: employee.id })
      .create()

    await service.transfer(admin, conversation.id, target.id)

    await employee.refresh()
    assert.equal(employee.advisorId, cabinetAdvisor.id)
    assert.lengthOf(await service.listForExpert(target), 1)
  })

  test('transfert refusé vers un expert désactivé, supprimé ou d’un cabinet client', async ({
    assert,
  }) => {
    const { service, admin, holder, target, conversation } = await setup()
    const cabinetAdvisor = await createAdvisor()
    const deleted = await createInHouseExpert()
    await deleted.merge({ deletedAt: DateTime.now() }).save()
    await target.merge({ disabledAt: DateTime.now() }).save()

    for (const id of [target.id, deleted.id, cabinetAdvisor.id, 999_999]) {
      await assert.rejects(
        () => service.transfer(admin, conversation.id, id),
        ExpertNotEligibleError
      )
    }
    await conversation.refresh()
    assert.equal(conversation.assignedExpertUserId, holder.id)
  })

  test('403 pour l’admin d’un cabinet client, 404 sur une conversation inconnue', async ({
    assert,
  }) => {
    const { service, admin, target, conversation } = await setup()
    const cabinetAdmin = await createAdmin()

    await assert.rejects(() => service.release(cabinetAdmin, conversation.id), ChatForbiddenError)
    await assert.rejects(
      () => service.transfer(cabinetAdmin, conversation.id, target.id),
      ChatForbiddenError
    )
    await assert.rejects(() => service.release(admin, 999_999), ChatConversationNotFoundError)
    await assert.rejects(
      () => service.transfer(admin, 999_999, target.id),
      ChatConversationNotFoundError
    )
  })
})
