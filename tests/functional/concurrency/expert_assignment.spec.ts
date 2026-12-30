import { ChatConversationFactory } from '#database/factories/chat_conversation_factory'
import { ExpertAssignmentChangedError } from '#exceptions/expert_request_errors'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { ExpertAssignmentService } from '#services/expert_assignment_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { PlatformTeamService } from '#services/platform_team_service'
import { SuperAdminUsersService } from '#services/super_admin_users_service'
import { createB2cCandidate, createInHouseExpert } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/** Courses sur l'expert d'un particulier (#236) : chaque appel a sa connexion. */
function makeService() {
  const platform = new PlatformOrganizationService()
  return new ExpertAssignmentService(
    platform,
    new PlatformTeamService(
      platform,
      new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)
    ),
    new CandidateNotificationsService({ notify: async () => null } as any)
  )
}

async function followed() {
  const former = await createInHouseExpert()
  const { employee } = await createB2cCandidate({ expert: former })
  const conversation = await ChatConversationFactory.apply('active')
    .merge({ employeeId: employee.id, assignedExpertUserId: former.id })
    .create()
  return { former, employee, conversation }
}

test.group('Concurrence — expert d’un particulier (#236)', (group) => {
  group.each.setup(() => truncateDb())

  test('deux remplacements simultanés : un seul passe, l’autre est refusé', async ({ assert }) => {
    const { former, employee, conversation } = await followed()
    const targets = [await createInHouseExpert(), await createInHouseExpert()]
    const service = makeService()

    const results = await Promise.allSettled(
      targets.map((target) =>
        service.replace({
          employeeId: employee.id,
          expertUserId: target.id,
          currentExpertUserId: former.id,
        })
      )
    )

    const winner = results.findIndex(({ status }) => status === 'fulfilled')
    const refused = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    assert.lengthOf(refused, 1)
    assert.instanceOf(refused[0].reason, ExpertAssignmentChangedError)
    await Promise.all([employee.refresh(), conversation.refresh()])
    assert.equal(employee.advisorId, targets[winner].id)
    assert.equal(conversation.assignedExpertUserId, targets[winner].id)
  })

  test('remplacement et retrait simultanés : fiche et conversation restent d’accord', async ({
    assert,
  }) => {
    const { former, employee, conversation } = await followed()
    const target = await createInHouseExpert()
    const service = makeService()
    const current = { employeeId: employee.id, currentExpertUserId: former.id }

    const results = await Promise.allSettled([
      service.replace({ ...current, expertUserId: target.id }),
      service.remove(current),
    ])

    assert.lengthOf(
      results.filter(({ status }) => status === 'fulfilled'),
      1
    )
    await Promise.all([employee.refresh(), conversation.refresh()])
    assert.equal(employee.advisorId, results[0].status === 'fulfilled' ? target.id : null)
    assert.equal(conversation.assignedExpertUserId, employee.advisorId)
  })
})
