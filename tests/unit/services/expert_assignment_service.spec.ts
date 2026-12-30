import { ChatConversationFactory } from '#database/factories/chat_conversation_factory'
import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  ExpertAlreadyAssignedError,
  ExpertAssignmentChangedError,
  ExpertNotEligibleError,
} from '#exceptions/expert_request_errors'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { ExpertAssignmentService } from '#services/expert_assignment_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { PlatformTeamService } from '#services/platform_team_service'
import { SuperAdminUsersService } from '#services/super_admin_users_service'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import type { NotifyInput } from '#shared/types/notification/input'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
} from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

function makeService() {
  const sent: NotifyInput[] = []
  const platform = new PlatformOrganizationService()
  const service = new ExpertAssignmentService(
    platform,
    new PlatformTeamService(
      platform,
      new SuperAdminUsersService({ sendSetPasswordLink: async () => {} } as any)
    ),
    new CandidateNotificationsService({
      notify: async (input: NotifyInput) => {
        sent.push(input)
        return null
      },
    } as any)
  )
  return { service, sent }
}

/** Particulier suivi par `former`, qui a aussi pris sa conversation. */
async function followed() {
  const [former, next] = [await createInHouseExpert(), await createInHouseExpert()]
  const candidate = await createB2cCandidate({ paid: true, expert: former })
  const conversation = await ChatConversationFactory.apply('active')
    .merge({ employeeId: candidate.employee.id, assignedExpertUserId: former.id })
    .create()
  return { former, next, conversation, ...candidate }
}

const summary = (sent: NotifyInput[]) => sent.map(({ userId, type }) => [userId, type])

test.group('ExpertAssignmentService (#236)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('replace : fiche et conversation passent au nouvel expert, les trois sont prévenus', async ({
    assert,
  }) => {
    const { service, sent } = makeService()
    const { former, next, conversation, user, employee } = await followed()

    await service.replace({
      employeeId: employee.id,
      expertUserId: next.id,
      currentExpertUserId: former.id,
    })

    await Promise.all([employee.refresh(), conversation.refresh()])
    assert.equal(employee.advisorId, next.id)
    assert.equal(conversation.assignedExpertUserId, next.id)
    assert.deepEqual(summary(sent), [
      [user.id, NOTIFICATION_TYPES.EXPERT_ASSIGNED],
      [next.id, NOTIFICATION_TYPES.CANDIDATE_ASSIGNED],
      [former.id, NOTIFICATION_TYPES.CANDIDATE_UNASSIGNED],
    ])
    const toTeam = JSON.stringify(sent.slice(1))
    assert.notInclude(toTeam, employee.name)
    assert.notInclude(toTeam, employee.email)
  })

  test('remove : plus d’expert ni de prise, particulier et ancien expert prévenus', async ({
    assert,
  }) => {
    const { service, sent } = makeService()
    const { former, conversation, user, employee } = await followed()

    await service.remove({ employeeId: employee.id, currentExpertUserId: former.id })

    await Promise.all([employee.refresh(), conversation.refresh()])
    assert.isNull(employee.advisorId)
    assert.isNull(conversation.assignedExpertUserId)
    assert.deepEqual(summary(sent), [
      [user.id, NOTIFICATION_TYPES.EXPERT_UNASSIGNED],
      [former.id, NOTIFICATION_TYPES.CANDIDATE_UNASSIGNED],
    ])
  })

  test('un expert désactivé peut être remplacé ou retiré', async ({ assert }) => {
    const { service } = makeService()
    const { former, next, employee } = await followed()
    await former.merge({ disabledAt: DateTime.now() }).save()

    await service.replace({
      employeeId: employee.id,
      expertUserId: next.id,
      currentExpertUserId: former.id,
    })
    await employee.refresh()
    assert.equal(employee.advisorId, next.id)
  })

  test('refus sans effet : expert inéligible, identique, ou affichage périmé', async ({
    assert,
  }) => {
    const { service, sent } = makeService()
    const { former, next, conversation, employee } = await followed()
    const cabinetAdvisor = await createAdvisor()
    const current = { employeeId: employee.id, currentExpertUserId: former.id }

    const refusals = [
      [{ ...current, expertUserId: cabinetAdvisor.id }, ExpertNotEligibleError],
      [{ ...current, expertUserId: former.id }, ExpertAlreadyAssignedError],
      [
        { ...current, currentExpertUserId: next.id, expertUserId: next.id },
        ExpertAssignmentChangedError,
      ],
    ] as const
    for (const [input, expected] of refusals) {
      const error = await service.replace(input).catch((e) => e)
      assert.instanceOf(error, expected)
    }

    await Promise.all([employee.refresh(), conversation.refresh()])
    assert.equal(employee.advisorId, former.id)
    assert.equal(conversation.assignedExpertUserId, former.id)
    assert.lengthOf(sent, 0)
  })

  test('candidat de cabinet : introuvable, sa fiche ne change pas', async ({ assert }) => {
    const { service, sent } = makeService()
    const expert = await createInHouseExpert()
    const { employee } = await createCandidate()
    const advisor = await createAdvisor()
    await employee.merge({ advisorId: advisor.id }).save()
    const input = { employeeId: employee.id, currentExpertUserId: advisor.id }

    for (const attempt of [
      () => service.replace({ ...input, expertUserId: expert.id }),
      () => service.remove(input),
    ]) {
      const error = await attempt().catch((e) => e)
      assert.instanceOf(error, EmployeeNotFoundError)
    }

    await employee.refresh()
    assert.equal(employee.advisorId, advisor.id)
    assert.lengthOf(sent, 0)
  })
})
