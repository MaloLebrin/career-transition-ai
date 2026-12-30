import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import {
  ExpertAlreadyAssignedError,
  ExpertNotEligibleError,
  ExpertRequestAccessRevokedError,
  ExpertRequestAlreadyPendingError,
  ExpertRequestNotAvailableError,
  ExpertRequestNotFoundError,
  ExpertRequestNotPendingError,
  ExpertRequestRequiresPaymentError,
} from '#exceptions/expert_request_errors'
import Employee from '#models/employee'
import ExpertRequest from '#models/expert_request'
import type User from '#models/user'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { EntitlementsService } from '#services/entitlements_service'
import { reportError } from '#services/error_tracking_service'
import { MailService } from '#services/mail/mail_service'
import { TeamAlertMailService } from '#services/mail/team_alert_mail_service'
import { PlatformTeamService } from '#services/platform_team_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import {
  EXPERT_REQUEST_STATUSES,
  EXPERT_SUPPORT_LOCK_REASONS,
  type ExpertSupportLockReason,
} from '#shared/constants/expert_request'
import type {
  AdminExpertRequestRow,
  AssignExpertInput,
  DeclineExpertRequestInput,
} from '#shared/types/expert_request/admin'
import type { CreateExpertRequestInput } from '#shared/types/expert_request/inputs'
import type { ExpertRequestView, ExpertSupportView } from '#shared/types/expert_request/views'
import { onUniqueViolation } from '#utils/unique_violation'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/**
 * Demandes d'accompagnement par un expert (#103), côté candidat.
 *
 * Réservées aux particuliers dont le forfait est réglé : un candidat B2B est
 * déjà accompagné par son conseiller (403), un particulier non payé passe par
 * l'offre (403). Une seule demande en attente à la fois (409, doublé d'un
 * index unique partiel). Les super admins sont notifiés, puis assignent un
 * expert interne ou refusent (#105).
 */
/** Index unique partiel « une demande `pending` par candidat » (migration `1780100000005`). */
const EXPERT_REQUEST_ONE_PENDING_INDEX = 'expert_requests_one_pending_per_employee'

@inject()
export class ExpertRequestsService {
  constructor(
    private entitlements: EntitlementsService,
    private notifications: CandidateNotificationsService,
    private team: PlatformTeamService,
    private alerts: TeamAlertMailService = new TeamAlertMailService(new MailService())
  ) {}

  public async supportViewFor(user: User): Promise<ExpertSupportView> {
    const employee = await this.ownEmployee(user)
    await employee.load('advisor', (q) => q.select('id', 'name'))
    const lockedReason = await this.lockedReasonFor(employee)
    const latest = await ExpertRequest.query()
      .where('employeeId', employee.id)
      // Deux demandes créées dans la même milliseconde : l'id départage.
      .orderBy([
        { column: 'createdAt', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
      .first()

    // Expert retiré depuis (#236) : la demande acceptée est close, une nouvelle est possible.
    const isOver = employee.advisor === null && latest?.status === EXPERT_REQUEST_STATUSES.ACCEPTED

    return {
      eligible: lockedReason === null,
      lockedReason,
      request: latest && !isOver ? toView(latest) : null,
      expert: employee.advisor ? { name: employee.advisor.name } : null,
    }
  }

  public async createForUser(user: User, input: CreateExpertRequestInput): Promise<ExpertRequest> {
    const employee = await this.ownEmployee(user)
    const lockedReason = await this.lockedReasonFor(employee)
    if (lockedReason === EXPERT_SUPPORT_LOCK_REASONS.B2B) throw new ExpertRequestNotAvailableError()
    if (lockedReason === EXPERT_SUPPORT_LOCK_REASONS.PAYMENT) {
      throw new ExpertRequestRequiresPaymentError()
    }
    if (employee.advisorId !== null) throw new ExpertAlreadyAssignedError()

    const pending = await ExpertRequest.query()
      .where('employeeId', employee.id)
      .where('status', EXPERT_REQUEST_STATUSES.PENDING)
      .first()
    if (pending) throw new ExpertRequestAlreadyPendingError()

    // Deux envois simultanés passent tous deux le contrôle ci-dessus : l'index
    // unique partiel refuse le second, traduit en 409 au lieu d'une 500 (#173).
    const request = await onUniqueViolation(
      EXPERT_REQUEST_ONE_PENDING_INDEX,
      (trx) =>
        ExpertRequest.create(
          {
            employeeId: employee.id,
            organizationId: employee.organizationId,
            message: input.message.trim(),
            availability: input.availability?.trim() || null,
            status: EXPERT_REQUEST_STATUSES.PENDING,
          },
          { client: trx }
        ),
      () => {
        throw new ExpertRequestAlreadyPendingError()
      }
    )

    await this.notifications.expertRequested(employee, request)
    await this.alertTeam(employee, request)
    return request
  }

  /** Alerte e-mail de l'équipe, au mieux : la demande est déjà enregistrée. */
  private async alertTeam(employee: Employee, request: ExpertRequest): Promise<void> {
    try {
      await this.alerts.expertRequested({
        expertRequestId: request.id,
        employeeId: employee.id,
        availability: request.availability,
      })
    } catch (error) {
      reportError(error, {
        tags: { feature: 'expert_requests', step: 'alert_created' },
        extra: { expertRequestId: request.id },
      })
    }
  }

  public async listForEmployee(employee: Employee): Promise<ExpertRequestView[]> {
    const rows = await ExpertRequest.query()
      .where('employeeId', employee.id)
      .orderBy([
        { column: 'createdAt', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
    return rows.map(toView)
  }

  // ----- Back-office super admin (#105) -----

  /** Toutes les demandes, les plus récentes d'abord, avec candidat, expert et droit. */
  public async listForAdmin(): Promise<AdminExpertRequestRow[]> {
    const rows = await ExpertRequest.query()
      .preload('employee', (q) => q.select('id', 'name', 'email'))
      .preload('assignedExpert', (q) => q.select('id', 'name'))
      .preload('handledBy', (q) => q.select('id', 'name'))
      .orderBy([
        { column: 'createdAt', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])

    const paid = await this.entitlements.employeeIdsWithResultsAccess(
      rows.map((row) => row.employeeId)
    )
    const result: AdminExpertRequestRow[] = []
    for (const row of rows) {
      result.push({
        ...toView(row),
        candidate: {
          id: row.employee.id,
          name: row.employee.name,
          email: row.employee.email,
          hasPaidAccess: paid.has(row.employee.id),
        },
        assignedExpert: row.assignedExpert
          ? { id: row.assignedExpert.id, name: row.assignedExpert.name }
          : null,
        handledBy: row.handledBy ? { id: row.handledBy.id, name: row.handledBy.name } : null,
      })
    }
    return result
  }

  /**
   * Assigne un membre de l'équipe interne : `employees.advisor_id` posé, demande
   * acceptée, candidat et expert prévenus. 404 demande inconnue, 409 déjà
   * traitée, 422 utilisateur hors équipe interne. Le droit est revérifié (#212) :
   * remboursé ou retiré depuis la demande, celle-ci est clôturée (409).
   */
  public async assign(actor: User, input: AssignExpertInput): Promise<ExpertRequest> {
    const outcome = await db.transaction(async (trx) => {
      // Verrou de l'équipe d'abord (#216) : l'expert ne peut pas être désactivé
      // (`TeamMembersService`, même verrou) entre le contrôle et l'assignation.
      await this.team.lockEligibleExpertIds(trx)
      const request = await this.lockPendingRequest(input.requestId, trx)
      const employee = await Employee.query({ client: trx })
        .where('id', request.employeeId)
        .whereNull('deletedAt')
        .forUpdate()
        .first()
      if (!employee) throw new ExpertRequestNotFoundError()

      // Le candidat est déjà suivi : la demande n'a plus d'objet, on la clôt.
      if (employee.advisorId !== null) {
        await this.close(request, actor)
        return { closed: new ExpertAlreadyAssignedError() }
      }
      if ((await this.lockedReasonFor(employee, trx)) === EXPERT_SUPPORT_LOCK_REASONS.PAYMENT) {
        await this.close(request, actor)
        return { closed: new ExpertRequestAccessRevokedError() }
      }

      // Éligibilité revérifiée dans la transaction (rôle ou compte changé entre-temps).
      const expert = await this.team.findEligibleExpert(input.expertUserId, trx)
      if (!expert) throw new ExpertNotEligibleError()

      employee.advisorId = expert.id
      await employee.save()
      request.merge({
        status: EXPERT_REQUEST_STATUSES.ACCEPTED,
        handledByUserId: actor.id,
        assignedExpertUserId: expert.id,
        handledAt: DateTime.now(),
        declineReason: null,
      })
      await request.save()
      return { closed: null, request, employee, expert }
    })

    // Levée après le commit : la clôture doit être conservée.
    if (outcome.closed) throw outcome.closed
    await this.notifications.expertAssigned(outcome.employee, outcome.expert)
    await this.notifications.candidateAssigned(outcome.expert, outcome.employee)
    return outcome.request
  }

  /** Clôt une demande devenue sans objet, dans la transaction qui l'a verrouillée. */
  private async close(request: ExpertRequest, actor: User): Promise<void> {
    await request
      .merge({
        status: EXPERT_REQUEST_STATUSES.CLOSED,
        handledByUserId: actor.id,
        handledAt: DateTime.now(),
      })
      .save()
  }

  /** Refuse une demande en attente avec un motif ; le candidat est prévenu et peut redemander. */
  public async decline(actor: User, input: DeclineExpertRequestInput): Promise<ExpertRequest> {
    const reason = input.reason.trim()
    const request = await db.transaction(async (trx) => {
      const locked = await this.lockPendingRequest(input.requestId, trx)
      locked.merge({
        status: EXPERT_REQUEST_STATUSES.DECLINED,
        handledByUserId: actor.id,
        handledAt: DateTime.now(),
        declineReason: reason,
      })
      await locked.save()
      return locked
    })

    const employee = await Employee.find(request.employeeId)
    if (employee) await this.notifications.expertRequestDeclined(employee, reason)
    return request
  }

  /** Demande verrouillée (`FOR UPDATE`) : deux traitements simultanés ne passent pas ensemble. */
  private async lockPendingRequest(
    requestId: number,
    trx: TransactionClientContract
  ): Promise<ExpertRequest> {
    const request = await ExpertRequest.query({ client: trx })
      .where('id', requestId)
      .forUpdate()
      .first()
    if (!request) throw new ExpertRequestNotFoundError()
    if (!request.isPending) throw new ExpertRequestNotPendingError()
    return request
  }

  private async lockedReasonFor(
    employee: Employee,
    client?: TransactionClientContract
  ): Promise<ExpertSupportLockReason | null> {
    if (employee.accountType !== ACCOUNT_TYPES.B2C) return EXPERT_SUPPORT_LOCK_REASONS.B2B
    if (!(await this.entitlements.hasResultsAccess(employee.id, client))) {
      return EXPERT_SUPPORT_LOCK_REASONS.PAYMENT
    }
    return null
  }

  private async ownEmployee(user: User): Promise<Employee> {
    const employee = await Employee.query()
      .where('userId', user.id)
      .where('organizationId', user.organizationId)
      .whereNull('deletedAt')
      .first()
    if (!employee) throw new CandidateProfileNotFoundError()
    return employee
  }
}

function toView(request: ExpertRequest): ExpertRequestView {
  return {
    id: request.id,
    status: request.status,
    message: request.message,
    availability: request.availability,
    createdAt: request.createdAt.toISO()!,
    handledAt: request.handledAt?.toISO() ?? null,
    declineReason: request.declineReason,
  }
}
