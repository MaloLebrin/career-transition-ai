import Employee from '#models/employee'
import User from '#models/user'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { SuperAdminUsersService } from '#services/super_admin_users_service'
import { PLATFORM_TEAM_ROLES, type PlatformTeamRole } from '#shared/constants/roles'
import type {
  InvitePlatformMemberInput,
  PlatformTeamMember,
} from '#shared/types/expert_request/admin'
import { lockOrganization } from '#utils/organization_lock'
import { inject } from '@adonisjs/core'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Équipe interne de l'organisation plateforme (#105) : les experts qu'un
 * super admin assigne aux particuliers. Rôles `PLATFORM_TEAM_ROLES` (jamais
 * `employee`, cf. #96, ni `super_admin`), hors comptes supprimés.
 *
 * **Expert éligible** (#216) : membre de cette équipe dont le compte n'est ni
 * supprimé ni désactivé. La règle vit ici seulement (`eligibleExperts`) :
 * assignation, file du chat, notifications d'équipe et canal temps réel la
 * lisent par `eligibleExpertIds`, `findEligibleExpert` ou `listAssignable`.
 */
@inject()
export class PlatformTeamService {
  constructor(
    private platformOrganization: PlatformOrganizationService,
    private users: SuperAdminUsersService
  ) {}

  /** Toute l'équipe, comptes désactivés compris (`disabled`) : leurs candidats sont à réassigner. */
  public async listMembers(): Promise<PlatformTeamMember[]> {
    const platformId = await this.platformOrganization.getId()
    const members = await this.teamMembers(platformId)
      .orderBy('name', 'asc')
      .select('id', 'name', 'email', 'role', 'onboardingCompletedAt', 'disabledAt')
    if (members.length === 0) return []

    const counts = await Employee.query()
      .whereIn(
        'advisorId',
        members.map((member) => member.id)
      )
      .whereNull('deletedAt')
      .groupBy('advisorId')
      .select('advisorId')
      .count('* as total')
    const countByExpert = new Map(
      counts.map((row) => [Number(row.advisorId), Number(row.$extras.total ?? 0)])
    )

    return members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role as PlatformTeamRole,
      onboardingCompleted: member.onboardingCompletedAt !== null,
      disabled: member.disabledAt !== null,
      assignedCandidatesCount: countByExpert.get(member.id) ?? 0,
    }))
  }

  /** Membres proposés à l'assignation d'un candidat : les experts éligibles. */
  public async listAssignable(): Promise<PlatformTeamMember[]> {
    const members = await this.listMembers()
    return members.filter((member) => !member.disabled)
  }

  /** Expert éligible, ou `null`. */
  public async findEligibleExpert(
    userId: number,
    trx?: TransactionClientContract
  ): Promise<User | null> {
    const platformId = await this.platformOrganization.getId(trx)
    return this.eligibleExperts(platformId, trx).where('id', userId).first()
  }

  public async eligibleExpertIds(trx?: TransactionClientContract): Promise<number[]> {
    const platformId = await this.platformOrganization.getId(trx)
    const experts = await this.eligibleExperts(platformId, trx).select('id')
    return experts.map((expert) => expert.id)
  }

  /**
   * Verrou de l'équipe puis experts éligibles lus sous ce verrou. À prendre en
   * tête de toute transaction qui attribue un candidat ou une conversation : la
   * désactivation et le changement de rôle (`TeamMembersService`) prennent le même.
   */
  public async lockEligibleExpertIds(trx: TransactionClientContract): Promise<number[]> {
    await lockOrganization(trx, await this.platformOrganization.getId(trx))
    return this.eligibleExpertIds(trx)
  }

  private eligibleExperts(platformId: number, trx?: TransactionClientContract) {
    return this.teamMembers(platformId, trx).whereNull('disabledAt')
  }

  private teamMembers(platformId: number, trx?: TransactionClientContract) {
    return User.query({ client: trx })
      .where('organizationId', platformId)
      .whereIn('role', [...PLATFORM_TEAM_ROLES])
      .whereNull('deletedAt')
  }

  /** Invitation d'un membre interne : même parcours d'activation que les cabinets. */
  public async invite(input: InvitePlatformMemberInput): Promise<User> {
    const platformId = await this.platformOrganization.getId()
    return this.users.createUserWithInvite({
      organizationId: platformId,
      name: input.name,
      email: input.email,
      role: input.role,
      platformOrganizationId: platformId,
      allowPlatformOrganization: true,
    })
  }
}
