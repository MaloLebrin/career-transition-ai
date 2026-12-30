import { ChatConversationFactory } from '#database/factories/chat_conversation_factory'
import { ChatMessageFactory } from '#database/factories/chat_message_factory'
import { ExpertRequestFactory } from '#database/factories/expert_request_factory'
import { NoteFactory } from '#database/factories/note_factory'
import {
  EXPERT_REMOVED_MESSAGE,
  EXPERT_REPLACED_MESSAGE,
} from '#controllers/super_admin_expert_assignments_controller'
import ChatMessage from '#models/chat_message'
import Employee from '#models/employee'
import ExpertRequest from '#models/expert_request'
import Note from '#models/note'
import Notification from '#models/notification'
import { ChatService } from '#services/chat_service'
import { BILLING_ADMIN_PATHS } from '#shared/constants/billing'
import { CHAT_ASSIGNMENTS, CHAT_PATHS } from '#shared/constants/chat'
import { EXPERT_REQUEST_PATHS, EXPERT_REQUEST_STATUSES } from '#shared/constants/expert_request'
import { NOTE_VISIBILITY } from '#shared/constants/note'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createPlatformOrganization,
  createSuperAdmin,
} from '#tests/support/actors'
import { assertFieldErrors } from '#tests/support/validation'
import { truncateDb } from '#tests/utils/db'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'

/**
 * Expert d'un particulier (#236) :
 * - `PUT    /dashboard/super-admin/b2c/:employeeId/expert` → remplacement ;
 * - `DELETE /dashboard/super-admin/b2c/:employeeId/expert` → retrait.
 */
async function followedCandidate() {
  const superAdmin = await createSuperAdmin()
  const [former, next] = [await createInHouseExpert(), await createInHouseExpert()]
  const candidate = await createB2cCandidate({ paid: true, expert: former })
  const conversation = await ChatConversationFactory.apply('active')
    .merge({ employeeId: candidate.employee.id, assignedExpertUserId: former.id })
    .create()
  await ChatMessageFactory.merge({
    conversationId: conversation.id,
    authorUserId: candidate.user.id,
    body: 'Bonjour',
  }).create()
  await ExpertRequestFactory.merge({
    employeeId: candidate.employee.id,
    organizationId: candidate.employee.organizationId,
    assignedExpertUserId: former.id,
  })
    .apply('accepted')
    .create()
  return {
    ...candidate,
    superAdmin,
    former,
    next,
    conversation,
    path: BILLING_ADMIN_PATHS.expert(candidate.employee.id),
    record: `/dashboard/conseiller/employees/${candidate.employee.id}`,
  }
}

const typesFor = async (userId: number) => {
  const notifications = await Notification.query().where('userId', userId)
  return notifications.map(({ type }) => type)
}

test.group('Super admin — expert d’un particulier (#236)', (group) => {
  group.each.setup(() => truncateDb())

  test('remplacement : l’ancien expert perd fiche, chat et canal, le nouveau les reçoit avec l’historique', async ({
    client,
    assert,
  }) => {
    const { superAdmin, former, next, user, conversation, path, record } = await followedCandidate()
    const chat = CHAT_PATHS.expertShow(conversation.id)
    const before = await client.get(record).loginAs(former).withInertia()
    before.assertStatus(200)

    const response = await client
      .put(path)
      .loginAs(superAdmin)
      .header('referer', `${BILLING_ADMIN_PATHS.b2c}?page=2`)
      .json({ expertUserId: next.id, currentExpertUserId: former.id })
      .redirects(0)
    response.assertStatus(302)
    response.assertHeader('location', `${BILLING_ADMIN_PATHS.b2c}?page=2`)
    response.assertFlashMessage('success', EXPERT_REPLACED_MESSAGE)

    for (const page of [record, chat]) {
      const denied = await client.get(page).loginAs(former).redirects(0)
      denied.assertStatus(404)
      const granted = await client.get(page).loginAs(next).withInertia()
      granted.assertStatus(200)
    }
    const send = await client
      .post(CHAT_PATHS.expertMessages(conversation.id))
      .loginAs(former)
      .json({ body: 'Encore moi' })
      .redirects(0)
    send.assertStatus(404)
    assert.lengthOf(await ChatMessage.query().where('conversationId', conversation.id), 1)

    const chats = await app.container.make(ChatService)
    assert.isFalse(await chats.canSubscribe(former, conversation.id))
    assert.isTrue(await chats.canSubscribe(next, conversation.id))

    assert.deepEqual(await typesFor(user.id), [NOTIFICATION_TYPES.EXPERT_ASSIGNED])
    assert.deepEqual(await typesFor(next.id), [NOTIFICATION_TYPES.CANDIDATE_ASSIGNED])
    assert.deepEqual(await typesFor(former.id), [NOTIFICATION_TYPES.CANDIDATE_UNASSIGNED])
  })

  test('les notes privées de l’ancien expert restent en base, illisibles par le nouveau', async ({
    client,
    assert,
  }) => {
    const { superAdmin, former, next, employee, path, record } = await followedCandidate()
    const note = await NoteFactory.merge({
      employeeId: employee.id,
      organizationId: employee.organizationId,
      authorId: former.id,
      visibility: NOTE_VISIBILITY.PRIVATE,
      content: 'Ressenti confidentiel',
    }).create()

    await client
      .put(path)
      .loginAs(superAdmin)
      .json({ expertUserId: next.id, currentExpertUserId: former.id })
      .redirects(0)

    assert.isNotNull(await Note.find(note.id))
    const page = await client.get(record).loginAs(next).withInertia()
    page.assertStatus(200)
    assert.notInclude(page.text(), 'Ressenti confidentiel')
  })

  test('retrait : conversation en file commune, nouvelle demande possible, historique conservé', async ({
    client,
    assert,
  }) => {
    const { superAdmin, former, next, user, employee, conversation, path, record } =
      await followedCandidate()

    const response = await client
      .delete(path)
      .loginAs(superAdmin)
      .header('referer', `${BILLING_ADMIN_PATHS.b2c}?page=2`)
      .json({ currentExpertUserId: former.id })
      .redirects(0)
    response.assertStatus(302)
    response.assertHeader('location', `${BILLING_ADMIN_PATHS.b2c}?page=2`)
    response.assertFlashMessage('success', EXPERT_REMOVED_MESSAGE)

    const denied = await client.get(record).loginAs(former).redirects(0)
    denied.assertStatus(404)
    const queue = await client.get(CHAT_PATHS.expert).loginAs(next).withInertia()
    const [row] = queue.inertiaProps.conversations as Array<Record<string, unknown>>
    assert.equal(row.id, conversation.id)
    assert.equal(row.assignment, CHAT_ASSIGNMENTS.QUEUE)
    assert.deepEqual(await typesFor(user.id), [NOTIFICATION_TYPES.EXPERT_UNASSIGNED])

    const again = await client
      .post(EXPERT_REQUEST_PATHS.create)
      .loginAs(user)
      .json({ message: 'Je voudrais un nouvel expert pour la suite.' })
      .redirects(0)
    again.assertStatus(302)
    const requests = await ExpertRequest.query().where('employeeId', employee.id).orderBy('id')
    assert.deepEqual(
      requests.map(({ status }) => status),
      [EXPERT_REQUEST_STATUSES.ACCEPTED, EXPERT_REQUEST_STATUSES.PENDING]
    )
  })

  test('candidat de cabinet : 404, son conseiller ne change pas', async ({ client, assert }) => {
    const superAdmin = await createSuperAdmin()
    const expert = await createInHouseExpert()
    const { employee } = await createCandidate()
    const advisor = await createAdvisor()
    await employee.merge({ advisorId: advisor.id }).save()
    const path = BILLING_ADMIN_PATHS.expert(employee.id)

    const put = await client
      .put(path)
      .loginAs(superAdmin)
      .json({ expertUserId: expert.id, currentExpertUserId: advisor.id })
      .redirects(0)
    put.assertStatus(404)
    const remove = await client
      .delete(path)
      .loginAs(superAdmin)
      .json({ currentExpertUserId: advisor.id })
      .redirects(0)
    remove.assertStatus(404)
    const unchanged = await Employee.findOrFail(employee.id)
    assert.equal(unchanged.advisorId, advisor.id)
  })

  test('validation : expert requis et entier positif', async ({ client, assert }) => {
    const { superAdmin, path } = await followedCandidate()
    const response = await client
      .put(path)
      .loginAs(superAdmin)
      .header('referer', `${BILLING_ADMIN_PATHS.b2c}?page=2`)
      .json({ expertUserId: 0 })
      .redirects(0)
    assertFieldErrors(assert, response, ['expertUserId', 'currentExpertUserId'])
  })

  test('réservé au super admin', async ({ client, assert }) => {
    const { former, next, user, employee, path } = await followedCandidate()
    const platformAdmin = await createAdmin(await createPlatformOrganization())
    for (const actor of [former, user, platformAdmin]) {
      const response = await client
        .put(path)
        .loginAs(actor)
        .json({ expertUserId: next.id, currentExpertUserId: former.id })
        .redirects(0)
      response.assertStatus(403)
    }
    const unchanged = await Employee.findOrFail(employee.id)
    assert.equal(unchanged.advisorId, former.id)
  })
})
