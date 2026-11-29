import { ChatConversationNotFoundError } from '#exceptions/chat_errors'
import { ExpertRequestAlreadyPendingError } from '#exceptions/expert_request_errors'
import ChatConversation from '#models/chat_conversation'
import ChatMessage from '#models/chat_message'
import ExpertRequest from '#models/expert_request'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { ChatService } from '#services/chat_service'
import { ExpertRequestsService } from '#services/expert_requests_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { PlatformTeamService } from '#services/platform_team_service'
import { SuperAdminUsersService } from '#services/super_admin_users_service'
import { EXPERT_REQUEST_STATUSES } from '#shared/constants/expert_request'
import { createB2cCandidate, createInHouseExpert } from '#tests/support/actors'
import { makeEntitlements } from '#tests/support/entitlements'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Courses du chat et des demandes d'expert (#173) — suite `functional` pour que
 * chaque appel ait sa connexion (cf. `licenses.spec.ts`). Une violation
 * d'unicité doit devenir une issue métier, jamais une 500.
 */

/** Notifications ignorées : seules les écritures métier sont observées. */
const silentNotifications = new CandidateNotificationsService({
  notify: async () => null,
} as any)

function makeTeam() {
  const platform = new PlatformOrganizationService()
  const team = new PlatformTeamService(
    platform,
    new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)
  )
  return { platform, team }
}

function makeChat() {
  const { platform, team } = makeTeam()
  return new ChatService(team, platform, silentNotifications)
}

test.group('Concurrence — chat (#173)', (group) => {
  group.each.setup(() => truncateDb())

  test('deux premières visites simultanées : une seule conversation, pas de 500', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate()
    const service = makeChat()

    const [first, second] = await Promise.all([
      service.conversationForCandidate(user),
      service.conversationForCandidate(user),
    ])

    assert.equal(first.id, second.id)
    const rows = await ChatConversation.query().where('employeeId', employee.id)
    assert.lengthOf(rows, 1)
  })

  test('deux experts qui répondent ensemble à la file : un seul prend la conversation', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const service = makeChat()
    const conversation = await service.conversationForCandidate(user)
    const [alice, bob] = [await createInHouseExpert(), await createInHouseExpert()]

    const results = await Promise.allSettled([
      service.sendAsExpert(alice, conversation.id, { body: 'Bonjour, ici Alice' }),
      service.sendAsExpert(bob, conversation.id, { body: 'Bonjour, ici Bob' }),
    ])

    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<ChatMessage> => r.status === 'fulfilled'
    )
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    assert.lengthOf(fulfilled, 1)
    assert.lengthOf(rejected, 1)
    assert.instanceOf(rejected[0].reason, ChatConversationNotFoundError)

    await conversation.refresh()
    assert.equal(conversation.assignedExpertUserId, fulfilled[0].value.authorUserId)
    const messages = await ChatMessage.query().where('conversationId', conversation.id)
    assert.lengthOf(messages, 1)
    assert.equal(messages[0].authorUserId, conversation.assignedExpertUserId)
  })

  test('le même expert qui envoie deux réponses rapprochées : les deux sont enregistrées', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const service = makeChat()
    const conversation = await service.conversationForCandidate(user)
    const expert = await createInHouseExpert()

    const results = await Promise.allSettled([
      service.sendAsExpert(expert, conversation.id, { body: 'Bonjour' }),
      service.sendAsExpert(expert, conversation.id, { body: 'Je regarde votre dossier' }),
    ])

    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'fulfilled']
    )
    await conversation.refresh()
    assert.equal(conversation.assignedExpertUserId, expert.id)
    const messages = await ChatMessage.query().where('conversationId', conversation.id)
    assert.lengthOf(messages, 2)
  })

  test('double clic sur « Prendre » : idempotent pour le même expert', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    const service = makeChat()
    const conversation = await service.conversationForCandidate(user)
    const expert = await createInHouseExpert()

    const results = await Promise.allSettled([
      service.claim(expert, conversation.id),
      service.claim(expert, conversation.id),
    ])

    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'fulfilled']
    )
    await conversation.refresh()
    assert.equal(conversation.assignedExpertUserId, expert.id)
  })
})

test.group('Concurrence — demandes d’expert (#173)', (group) => {
  group.each.setup(() => truncateDb())

  test('deux demandes simultanées : une enregistrée, l’autre ExpertRequestAlreadyPendingError', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    const { team } = makeTeam()
    const service = new ExpertRequestsService(makeEntitlements(), silentNotifications, team, {
      expertRequested: async () => true,
    } as any)
    const input = { message: 'Je veux un accompagnement.' }

    const results = await Promise.allSettled([
      service.createForUser(user, input),
      service.createForUser(user, input),
    ])

    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    assert.lengthOf(rejected, 1)
    assert.instanceOf(rejected[0].reason, ExpertRequestAlreadyPendingError)
    const pending = await ExpertRequest.query()
      .where('employeeId', employee.id)
      .where('status', EXPERT_REQUEST_STATUSES.PENDING)
    assert.lengthOf(pending, 1)
  })
})
