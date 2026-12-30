import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  ExpertAlreadyAssignedError,
  ExpertAssignmentChangedError,
  ExpertNotEligibleError,
} from '#exceptions/expert_request_errors'
import ChatConversation from '#models/chat_conversation'
import Employee from '#models/employee'
import type User from '#models/user'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { PlatformTeamService } from '#services/platform_team_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import type { RemoveExpertInput, ReplaceExpertInput } from '#shared/types/expert_request/admin'
import { forNoKeyUpdate } from '#utils/row_lock'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Remplacement et retrait de l'expert d'un particulier par le super admin
 * (#236). La première assignation passe par `ExpertRequestsService.assign`.
 *
 * Les deux sources d'affectation changent dans la même transaction : l'expert de
 * la fiche (`employees.advisor_id`) et la prise de la conversation
 * (`chat_conversations.assigned_expert_user_id`), sans quoi une ancienne prise
 * rendrait la conversation à l'expert retiré. Les demandes d'accompagnement
 * passées restent telles quelles : elles disent qui a été assigné, et quand.
 * Rien d'autre n'est touché (plan, notes, messages, synthèse).
 */
@inject()
export class ExpertAssignmentService {
  constructor(
    private platformOrganization: PlatformOrganizationService,
    private team: PlatformTeamService,
    private notifications: CandidateNotificationsService
  ) {}

  /** Confie le particulier, avec sa conversation, à un autre membre éligible. */
  public async replace(input: ReplaceExpertInput): Promise<User> {
    const { employee, expert } = await db.transaction(async (trx) => {
      const locked = await this.lockFollowedCandidate(input, trx)
      if (input.expertUserId === input.currentExpertUserId) {
        throw new ExpertAlreadyAssignedError('Cet expert suit déjà ce particulier.')
      }
      const target = await this.team.findEligibleExpert(input.expertUserId, trx)
      if (!target) throw new ExpertNotEligibleError()
      await this.moveTo(locked, target.id, trx)
      return { employee: locked, expert: target }
    })

    await this.notifications.expertAssigned(employee, expert)
    await this.notifications.candidateAssigned(expert, employee)
    await this.notifications.candidateUnassigned(input.currentExpertUserId, employee)
    return expert
  }

  /** Retire l'expert : conversation dans la file commune, nouvelle demande possible. */
  public async remove(input: RemoveExpertInput): Promise<void> {
    const employee = await db.transaction(async (trx) => {
      const locked = await this.lockFollowedCandidate(input, trx)
      await this.moveTo(locked, null, trx)
      return locked
    })

    await this.notifications.expertUnassigned(employee)
    await this.notifications.candidateUnassigned(input.currentExpertUserId, employee)
  }

  /**
   * Verrou de l'équipe, le même que la désactivation d'un expert et les prises du
   * chat, puis de la fiche. Hors particulier de la plateforme → 404. L'expert lu
   * sous verrou doit être celui de l'écran : de deux changements simultanés, le
   * second est refusé au lieu d'écraser le premier.
   */
  private async lockFollowedCandidate(
    input: RemoveExpertInput,
    trx: TransactionClientContract
  ): Promise<Employee> {
    await this.team.lockEligibleExpertIds(trx)
    const employee = await forNoKeyUpdate(
      Employee.query({ client: trx })
        .where('id', input.employeeId)
        .where('organizationId', await this.platformOrganization.getId(trx))
        .where('accountType', ACCOUNT_TYPES.B2C)
        .whereNull('deletedAt')
    ).first()
    if (!employee) throw new EmployeeNotFoundError()
    if (employee.advisorId !== input.currentExpertUserId) throw new ExpertAssignmentChangedError()
    return employee
  }

  private async moveTo(
    employee: Employee,
    expertUserId: number | null,
    trx: TransactionClientContract
  ): Promise<void> {
    await employee.merge({ advisorId: expertUserId }).save()
    await ChatConversation.query({ client: trx })
      .where('employeeId', employee.id)
      .update({ assignedExpertUserId: expertUserId })
  }
}
