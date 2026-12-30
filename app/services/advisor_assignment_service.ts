import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import { TeamReassignTargetInvalidError } from '#exceptions/team_errors'
import Employee from '#models/employee'
import Organization from '#models/organization'
import User from '#models/user'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { ORGANIZATION_TEAM_ROLES } from '#shared/constants/organisation'
import { isConseillerDashboardRole } from '#shared/helpers/roles'
import type { AdvisorAssignment, EmployeeAdvisor } from '#shared/types/employee/advisor'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { lockOrganization } from '#utils/organization_lock'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Conseiller d'une fiche tel que l'admin le lit : `null` sans conseiller,
 * `active: false` s'il n'a plus accès (même règle que
 * `withoutActiveAdvisorScope`). `advisor` doit être préchargé.
 */
export function employeeAdvisor(employee: Employee): EmployeeAdvisor | null {
  const advisor = employee.advisor
  if (!advisor) return null
  return {
    name: advisor.name ?? advisor.email,
    active:
      advisor.organizationId === employee.organizationId &&
      isConseillerDashboardRole(advisor.role) &&
      !advisor.disabledAt &&
      !advisor.deletedAt,
  }
}

/**
 * Assignation d'une fiche à un conseiller par l'admin du cabinet (#230). Une
 * fiche sans conseiller actif n'est visible que de lui : il la repère dans la
 * liste et la confie ici. La réassignation de tous les candidats d'un membre
 * reste dans `TeamMembersService.reassignCandidates`.
 *
 * Sans objet sur l'organisation plateforme, dont les particuliers sont confiés à
 * un expert par `ExpertRequestsService.assign`, puis changés ou retirés par
 * `ExpertAssignmentService`.
 */
export class AdvisorAssignmentService {
  /** Admin d'un cabinet client, seul à voir qui suit chaque candidat et à en décider. */
  public async isCabinetAdmin(user: Pick<User, 'role' | 'organizationId'>): Promise<boolean> {
    if (user.role !== USERS_ROLES.ADMIN) return false
    const organization = await Organization.find(user.organizationId)
    return organization !== null && !organization.isPlatform
  }

  /** Bloc « Conseiller » de la fiche ; `null` pour qui ne peut pas assigner. */
  public async viewFor(user: User, employee: Employee): Promise<AdvisorAssignment | null> {
    if (!(await this.isCabinetAdmin(user))) return null
    await employee.load('advisor')
    const members = await this.activeMembers(user.organizationId).orderBy('name').orderBy('id')
    return {
      advisorId: employee.advisorId,
      advisor: employeeAdvisor(employee),
      members: members.map(({ id, name, email }) => ({ id, name: name ?? email })),
    }
  }

  /** Confie la fiche à un membre actif du cabinet, admin compris. */
  public async assign(actor: User, employeeId: number, toUserId: number): Promise<User> {
    if (!(await this.isCabinetAdmin(actor))) throw new EmployeeNotFoundError()
    // Même verrou que `TeamMembersService.setDisabled` : la cible ne peut pas
    // être désactivée entre le contrôle et l'écriture (#173).
    return db.transaction(async (trx) => {
      await lockOrganization(trx, actor.organizationId)
      const employee = await Employee.query({ client: trx })
        .where('id', employeeId)
        .where(teamEmployeeScope(actor))
        .first()
      if (!employee) throw new EmployeeNotFoundError()
      const target = await this.activeMembers(actor.organizationId, trx)
        .where('id', toUserId)
        .first()
      if (!target) throw new TeamReassignTargetInvalidError()
      await employee.merge({ advisorId: target.id }).save()
      return target
    })
  }

  private activeMembers(organizationId: number, trx?: TransactionClientContract) {
    return User.query({ client: trx })
      .where('organizationId', organizationId)
      .whereIn('role', [...ORGANIZATION_TEAM_ROLES])
      .whereNull('disabledAt')
      .whereNull('deletedAt')
  }
}
