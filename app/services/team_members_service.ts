import {
  AdvisorLicenseLimitReachedError,
  LAST_ADMIN_MESSAGE,
  TeamMemberLockedError,
  TeamMemberNotFoundError,
  TeamReassignTargetInvalidError,
} from '#exceptions/team_errors'
import ChatConversation from '#models/chat_conversation'
import Employee from '#models/employee'
import Organization from '#models/organization'
import User from '#models/user'
import {
  LICENSED_ADVISOR_ROLES,
  MAX_LICENSES_ADVISORS,
  type OrganizationTeamRole,
} from '#shared/constants/organisation'
import type { SuperAdminCreatableRole } from '#shared/constants/roles'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { lockOrganization } from '#utils/organization_lock'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/**
 * Gestion de l'équipe d'un cabinet par son administrateur (#71) : rôle,
 * désactivation, réassignation des candidats, licences conseiller.
 *
 * Toutes les lectures sont bornées à l'organisation de l'administrateur
 * (membre d'un autre cabinet → 404). L'organisation plateforme n'a pas de
 * limite de licences : son équipe est gérée par le super admin.
 *
 * Concurrence (#173) : licences et règle du dernier admin se vérifient sous le
 * verrou de l'organisation (`lockOrganization`), dans la transaction qui écrit.
 *
 * Le super admin passe par les mêmes contrôles (#214) : `applyRole`,
 * `applyDisabled` et `assertNotLastAdmin`, appelés sous le même verrou.
 *
 * Chat (#216) : un expert de la plateforme désactivé ou qui change de rôle rend
 * ses conversations à la file, sous le même verrou que `ChatService` prend pour
 * attribuer une conversation (docs/CHAT.md).
 */
export class TeamMembersService {
  /** Licences conseiller occupées : comptes admin / conseiller non désactivés (invitations en attente comprises). */
  public async countAdvisorSeats(
    organizationId: number,
    trx?: TransactionClientContract
  ): Promise<number> {
    const row = await User.query({ client: trx })
      .where('organizationId', organizationId)
      .whereIn('role', [...LICENSED_ADVISOR_ROLES])
      .whereNull('disabledAt')
      .count('* as total')
      .first()
    return Number(row?.$extras.total ?? 0)
  }

  /**
   * Refuse une nouvelle licence au-delà de `MAX_LICENSES_ADVISORS` (hors organisation plateforme).
   *
   * Prend le verrou de l'organisation dans `trx` : l'appelant qui occupe ensuite
   * une licence le fait dans cette même transaction, si bien que deux requêtes
   * simultanées ne prennent jamais ensemble la dernière licence. Sans `trx`,
   * simple contrôle (aucune écriture à protéger).
   */
  public async assertAdvisorSeatAvailable(
    organizationId: number,
    trx?: TransactionClientContract
  ): Promise<void> {
    if (!trx) {
      return db.transaction((own) => this.assertAdvisorSeatAvailable(organizationId, own))
    }
    // Plateforme sans limite : pas de verrou à prendre.
    const organization = await Organization.find(organizationId, { client: trx })
    if (!organization || organization.isPlatform) return
    await lockOrganization(trx, organizationId)
    if ((await this.countAdvisorSeats(organizationId, trx)) >= MAX_LICENSES_ADVISORS) {
      throw new AdvisorLicenseLimitReachedError(MAX_LICENSES_ADVISORS)
    }
  }

  public async changeRole(
    actor: User,
    memberId: number,
    role: OrganizationTeamRole
  ): Promise<User> {
    return db.transaction(async (trx) => {
      const organization = await lockOrganization(trx, actor.organizationId)
      const member = await this.findMember(actor, memberId, trx)
      this.assertNotSelf(actor, member)
      return this.applyRole(organization, member, role, trx)
    })
  }

  /**
   * Écrit le nouveau rôle, une fois le dernier admin et la licence contrôlés.
   * `organization` et `member` sont lus dans `trx`, après `lockOrganization`.
   */
  public async applyRole(
    organization: Organization | null,
    member: User,
    role: SuperAdminCreatableRole,
    trx: TransactionClientContract
  ): Promise<User> {
    if (member.role === role) return member

    await this.assertNotLastAdmin(member, trx)
    // Un expert n'occupe pas de licence, un conseiller ou un admin si (#214). Un
    // membre désactivé n'en occupe aucune : elle se vérifie à sa réactivation.
    const takesSeat =
      !member.disabledAt &&
      LICENSED_ADVISOR_ROLES.includes(role) &&
      !LICENSED_ADVISOR_ROLES.includes(member.role)
    if (takesSeat) await this.assertAdvisorSeatAvailable(member.organizationId, trx)

    member.role = role
    await member.useTransaction(trx).save()
    await this.releaseConversations(organization, member, trx)
    return member
  }

  /** Désactive (accès coupé, données conservées) ou réactive un membre ; la réactivation reprend une licence. */
  public async setDisabled(actor: User, memberId: number, disabled: boolean): Promise<User> {
    return db.transaction(async (trx) => {
      // Verrou d'abord : le membre est relu, puis les comptes faits, sous le verrou.
      const organization = await lockOrganization(trx, actor.organizationId)
      const member = await this.findMember(actor, memberId, trx)
      this.assertNotSelf(actor, member)
      return this.applyDisabled(organization, member, disabled, trx)
    })
  }

  /**
   * Désactive ou réactive un compte, une fois le dernier admin et la licence
   * contrôlés ; déjà dans l'état demandé → rien. Mêmes conditions d'appel que
   * `applyRole` ; `allowSoleAccount` : voir `assertNotLastAdmin`.
   */
  public async applyDisabled(
    organization: Organization | null,
    member: User,
    disabled: boolean,
    trx: TransactionClientContract,
    options: { allowSoleAccount?: boolean } = {}
  ): Promise<User> {
    if (disabled === (member.disabledAt !== null)) return member

    if (disabled) {
      await this.assertNotLastAdmin(member, trx, options)
    } else if (LICENSED_ADVISOR_ROLES.includes(member.role)) {
      await this.assertAdvisorSeatAvailable(member.organizationId, trx)
    }
    member.disabledAt = disabled ? DateTime.now() : null
    await member.useTransaction(trx).save()
    // À la réactivation aussi : une prise restée d'avant #216 ne lui revient pas.
    await this.releaseConversations(organization, member, trx)
    return member
  }

  /** Confie tous les candidats d'un membre à un autre membre actif du cabinet. Retourne le nombre de fiches déplacées. */
  public async reassignCandidates(
    actor: User,
    fromMemberId: number,
    toMemberId: number
  ): Promise<number> {
    // Sous le verrou de l'organisation (#173) : la cible ne peut pas être
    // désactivée (`setDisabled`, même verrou) entre le contrôle et le transfert.
    return db.transaction(async (trx) => {
      await lockOrganization(trx, actor.organizationId)
      const from = await this.findMember(actor, fromMemberId, trx)
      if (toMemberId === from.id) throw new TeamReassignTargetInvalidError()
      const to = await User.query({ client: trx })
        .where('id', toMemberId)
        .where('organizationId', actor.organizationId)
        .whereIn('role', [USERS_ROLES.ADMIN, USERS_ROLES.ADVISOR, USERS_ROLES.EXPERT])
        .whereNull('disabledAt')
        .whereNull('deletedAt')
        .first()
      if (!to) throw new TeamReassignTargetInvalidError()

      const updated = await Employee.query({ client: trx })
        .where('organizationId', actor.organizationId)
        .where('advisorId', from.id)
        .update({ advisorId: to.id })
      return Number(updated[0] ?? 0)
    })
  }

  /**
   * Conversations tenues par `member`, prises ou suivies par la fiche : la prise
   * est effacée, `employees.advisor_id` non (la fiche se réassigne, et l'expert
   * réactivé la retrouve). Hors plateforme, le conseiller n'est jamais
   * l'interlocuteur du chat : rien à libérer.
   */
  private async releaseConversations(
    organization: Organization | null,
    member: User,
    trx: TransactionClientContract
  ): Promise<void> {
    if (!organization?.isPlatform) return
    await ChatConversation.query({ client: trx })
      .where((q) =>
        q
          .where('assignedExpertUserId', member.id)
          .orWhereIn(
            'employeeId',
            Employee.query({ client: trx }).where('advisorId', member.id).select('id')
          )
      )
      .update({ assignedExpertUserId: null })
  }

  private async findMember(
    actor: User,
    memberId: number,
    trx?: TransactionClientContract
  ): Promise<User> {
    const member = await User.query({ client: trx })
      .where('id', memberId)
      .where('organizationId', actor.organizationId)
      .whereIn('role', [USERS_ROLES.ADMIN, USERS_ROLES.ADVISOR, USERS_ROLES.EXPERT])
      .first()
    if (!member) throw new TeamMemberNotFoundError()
    return member
  }

  private assertNotSelf(actor: User, member: User): void {
    if (actor.id === member.id) throw new TeamMemberLockedError()
  }

  /**
   * Refuse de retirer `member` s'il est le dernier admin actif de son cabinet (sans
   * effet sur un autre rôle ou un compte désactivé). À appeler sous le verrou de
   * l'organisation : deux admins qui se retirent ensemble, un seul passe.
   *
   * `allowSoleAccount` (super admin, #214) : permis si le cabinet n'a aucun autre
   * compte, quel qu'en soit le rôle ou l'état. Personne n'y perd son administrateur,
   * et un cabinet vide peut ainsi être fermé.
   */
  public async assertNotLastAdmin(
    member: User,
    trx: TransactionClientContract,
    options: { allowSoleAccount?: boolean } = {}
  ): Promise<void> {
    if (member.role !== USERS_ROLES.ADMIN || member.disabledAt) return
    const others = () =>
      User.query({ client: trx })
        .where('organizationId', member.organizationId)
        .whereNot('id', member.id)
    if (await others().where('role', USERS_ROLES.ADMIN).whereNull('disabledAt').first()) return
    if (options.allowSoleAccount && !(await others().first())) return
    throw new TeamMemberLockedError(LAST_ADMIN_MESSAGE)
  }
}
