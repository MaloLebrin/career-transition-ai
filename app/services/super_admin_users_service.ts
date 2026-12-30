import { EMPLOYEE_ARCHIVED_MESSAGES, EmployeeArchivedError } from '#exceptions/employee_errors'
import DomainException from '#exceptions/domain_exception'
import {
  SuperAdminRoleLockedError,
  SuperAdminUserHasDataError,
  SuperAdminUserLockedError,
  SuperAdminUserNotFoundError,
} from '#exceptions/super_admin_user_errors'
import Employee from '#models/employee'
import type Organization from '#models/organization'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import User from '#models/user'
import { CandidateArchiveService } from '#services/candidate_archive_service'
import { clientAccountsScope } from '#services/client_scope_service'
import { OnboardingMailService } from '#services/onboarding_mail_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { TeamMembersService } from '#services/team_members_service'
import { UserEmailService } from '#services/user_email_service'
import type { SuperAdminCreatableRole } from '#shared/constants/roles'
import { LICENSED_ADVISOR_ROLES } from '#shared/constants/organisation'
import { LIST_PAGE_SIZE } from '#shared/constants/pagination'
import { isSenderAccountInScope } from '#shared/helpers/contact_request/sender_account'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { Paginated } from '#shared/types/pagination'
import type { UserListItem, UserListParams, UserUpdateInput } from '#shared/types/super_admin/lists'
import { lockOrganization } from '#utils/organization_lock'
import { containsPattern, paginationMeta } from '#utils/pagination'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { randomBytes } from 'node:crypto'

/** Tables dont les lignes appartiennent au compte lui-même et partent avec lui. */
const OWN_RECORD_TABLES = ['onboarding_tokens', 'password_reset_tokens', 'notifications']

/** Code PostgreSQL d'une violation de clé étrangère. */
const FOREIGN_KEY_VIOLATION = '23503'

type CreatePlatformUserInput = {
  organizationId: number
  name: string
  email: string
  role: SuperAdminCreatableRole
  /** Organisation plateforme du super admin : interdite comme cible de création… */
  platformOrganizationId: number
  /** …sauf pour l'équipe interne (`PlatformTeamService.invite`, #105). */
  allowPlatformOrganization?: boolean
}

/**
 * Comptes des organisations clientes, gérés par le super admin (#73).
 *
 * Mêmes garde-fous que l'administrateur du cabinet (#214) : licences conseiller et
 * dernier admin actif, contrôlés par `TeamMembersService` sous le verrou du cabinet.
 */
@inject()
export class SuperAdminUsersService {
  constructor(
    private onboardingMailService: OnboardingMailService,
    private platformOrganizationService: PlatformOrganizationService = new PlatformOrganizationService(),
    private userEmails: UserEmailService = new UserEmailService(),
    private teamMembers: TeamMembersService = new TeamMembersService(),
    private candidateArchive: CandidateArchiveService = new CandidateArchiveService()
  ) {}

  /**
   * Une page des utilisateurs des organisations clientes (hors organisation plateforme).
   * Recherche par nom, e-mail ou nom du cabinet ; filtre de rôle côté base.
   */
  public async list(
    platformOrganizationId: number,
    params: UserListParams
  ): Promise<Paginated<UserListItem>> {
    const query = User.query()
      .where(clientAccountsScope(platformOrganizationId))
      .preload('organization', (q) => q.select('id', 'name'))
      .if(params.role !== null, (q) => q.where('role', params.role!))
      .orderBy([
        { column: 'name', order: 'asc' },
        { column: 'id', order: 'asc' },
      ])
    if (params.search) {
      const pattern = containsPattern(params.search)
      query.where((builder) => {
        builder
          .whereILike('name', pattern)
          .orWhereILike('email', pattern)
          .orWhereHas('organization', (org) => org.whereILike('name', pattern))
      })
    }

    const paginator = await query.paginate(params.page, LIST_PAGE_SIZE)
    return {
      items: paginator.all().map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organization: user.organization
          ? { id: user.organization.id, name: user.organization.name }
          : null,
        createdAt: user.createdAt?.toISO() ?? null,
        onboardingCompleted: user.onboardingCompletedAt !== null,
        disabledAt: user.disabledAt?.toISO() ?? null,
      })),
      pagination: paginationMeta(paginator, LIST_PAGE_SIZE),
    }
  }

  /**
   * Indique si le compte utilisateur est activé (`users.onboarding_completed_at` renseigné).
   */
  public static async hasCompletedOnboarding(userId: number): Promise<boolean> {
    const user = await User.query().where('id', userId).select('onboardingCompletedAt').first()
    return user?.onboardingCompletedAt !== null
  }

  /** Crée le compte et envoie son invitation. Admin ou conseiller : une licence du cabinet doit être libre (#214). */
  public async createUserWithInvite(input: CreatePlatformUserInput): Promise<User> {
    if (input.organizationId === input.platformOrganizationId && !input.allowPlatformOrganization) {
      throw new DomainException('Vous ne pouvez pas créer d’utilisateur dans cette organisation.', {
        status: 403,
      })
    }

    const email = input.email.trim()
    const name = input.name.trim()

    await this.userEmails.assertAvailable(email)

    const temporaryPassword = randomBytes(32).toString('hex')
    const { user, token } = await this.userEmails.guardWrite(() =>
      db.transaction(async (trx) => {
        if (LICENSED_ADVISOR_ROLES.includes(input.role)) {
          await this.teamMembers.assertAdvisorSeatAvailable(input.organizationId, trx)
        }
        const created = await User.create(
          {
            organizationId: input.organizationId,
            email,
            name,
            password: temporaryPassword,
            role: input.role,
          },
          { client: trx }
        )
        const invitation = await OnboardingToken.createForUser(created.id, {
          purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
          client: trx,
        })
        return { user: created, token: invitation }
      })
    )

    // Après la validation : jamais d'e-mail pour une création avortée.
    await this.onboardingMailService.sendSetPasswordLink({
      user,
      token,
    })

    return user
  }

  /**
   * Nouveau token + email. Refuse si l’utilisateur a déjà consommé un token, ou si
   * le candidat est archivé (#213 : ses liens en cours sont alors conservés).
   * Révoque les tokens non utilisés existants pour ce user.
   */
  public async resendOnboardingInvitation(user: User): Promise<void> {
    if (await this.candidateArchive.isAccessClosed(user)) {
      throw new EmployeeArchivedError(EMPLOYEE_ARCHIVED_MESSAGES.SUPER_ADMIN)
    }
    const completed = await SuperAdminUsersService.hasCompletedOnboarding(user.id)
    if (completed) {
      throw new DomainException('Cet utilisateur a déjà activé son compte.', { status: 400 })
    }

    await OnboardingToken.query().where('userId', user.id).whereNull('usedAt').delete()

    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    await this.onboardingMailService.sendSetPasswordLink({
      user,
      token,
    })
  }

  /**
   * Renvoie l'invitation d'un utilisateur d'une organisation cliente (inconnu ou
   * compte de la plateforme → 404). Rend l'utilisateur pour le message de succès.
   */
  public async resendOnboardingInvitationById(userId: number): Promise<User> {
    const user = await this.findInScope(userId)
    await this.resendOnboardingInvitation(user)
    return user
  }

  /**
   * Change le rôle d’un utilisateur d’une organisation cliente.
   *
   * Hors périmètre (inexistant ou compte de l’organisation plateforme, #92) → 404 ;
   * son propre compte, un autre super admin ou un candidat (#215) → 422.
   * Dernier admin du cabinet → 422, plus de licence conseiller → 409 (#214).
   * `super_admin` n’est jamais attribuable (`updateUserRoleValidator`).
   */
  public async updateRole(
    actor: User,
    userId: number,
    role: SuperAdminCreatableRole
  ): Promise<User> {
    return this.underLock(await this.findInScope(userId), async (user, organization, trx) => {
      if (user.id === actor.id || user.role === USERS_ROLES.SUPER_ADMIN) {
        throw new SuperAdminRoleLockedError()
      }
      // Candidat = rôle `employee` ou fiche liée (`employees.user_id`), même si le rôle a déjà changé.
      if (
        user.role === USERS_ROLES.EMPLOYEE ||
        (await Employee.query({ client: trx }).where('userId', user.id).first())
      ) {
        throw new SuperAdminRoleLockedError(
          'Le rôle d’un compte candidat ne peut pas être modifié.'
        )
      }
      return this.teamMembers.applyRole(organization, user, role, trx)
    })
  }

  /** Modifie le nom et l'e-mail (unique sur la plateforme) d'un utilisateur d'une organisation cliente. */
  public async update(userId: number, input: UserUpdateInput): Promise<User> {
    const user = await this.findInScope(userId)
    const email = input.email.trim()

    await this.userEmails.assertAvailable(email, { exceptUserId: user.id })

    user.name = input.name.trim()
    if (email.toLowerCase() !== user.email.toLowerCase()) {
      user.email = email
      // L'ancienne adresse ne vaut plus preuve : à reconfirmer.
      user.emailVerifiedAt = null
    }
    await this.userEmails.guardWrite(() => user.save())
    return user
  }

  /**
   * Désactive ou réactive un compte : connexion refusée et sessions coupées (voir `AuthMiddleware`),
   * données conservées. Son propre compte et les super admins sont exclus. Dernier admin d'un
   * cabinet qui a d'autres comptes → 422 ; réactiver un conseiller reprend une licence (#214).
   */
  public async setDisabled(actor: User, userId: number, disabled: boolean): Promise<User> {
    return this.writeDisabled(actor, await this.findInScope(userId), disabled)
  }

  /**
   * Désactive ou réactive le compte qui porte l'adresse d'une demande de contact. Portée plus
   * large que `setDisabled` : les candidats de l'organisation plateforme (particuliers) en font
   * partie, pas son équipe. Aucun compte à portée → 404 (au plus un compte par adresse, #169).
   */
  public async setDisabledForContactSender(
    actor: User,
    email: string,
    disabled: boolean
  ): Promise<User> {
    const platformOrganizationId = await this.platformOrganizationService.getId()
    const user = await this.userEmails.findByEmail(email)
    if (!user || !isSenderAccountInScope(platformOrganizationId, user)) {
      throw new SuperAdminUserNotFoundError()
    }
    return this.writeDisabled(actor, user, disabled)
  }

  private async writeDisabled(actor: User, target: User, disabled: boolean): Promise<User> {
    return this.underLock(target, async (user, organization, trx) => {
      this.assertNotLocked(actor, user)
      return this.teamMembers.applyDisabled(organization, user, disabled, trx, {
        allowSoleAccount: true,
      })
    })
  }

  /**
   * Supprime un compte et ses jetons. Si des données y sont encore rattachées (clé étrangère
   * restrictive), la suppression est refusée : il faut le désactiver. Dernier admin d'un cabinet
   * qui a d'autres comptes → 422 (#214).
   */
  public async destroy(actor: User, userId: number): Promise<void> {
    const target = await this.findInScope(userId)

    try {
      await this.underLock(target, async (user, _organization, trx) => {
        this.assertNotLocked(actor, user)
        await this.teamMembers.assertNotLastAdmin(user, trx, { allowSoleAccount: true })
        if (await this.hasLinkedData(user.id, trx)) throw new SuperAdminUserHasDataError()

        await OnboardingToken.query({ client: trx }).where('userId', user.id).delete()
        await user.useTransaction(trx).delete()
      })
    } catch (error) {
      if ((error as { code?: string }).code === FOREIGN_KEY_VIOLATION) {
        throw new SuperAdminUserHasDataError()
      }
      throw error
    }
  }

  /**
   * Une table autre que les jetons et notifications du compte référence-t-elle ce compte ?
   * Les clés étrangères vers `users` sont pour la plupart en CASCADE ou SET NULL : sans ce
   * contrôle, supprimer un conseiller effacerait ses notes ou détacherait un candidat de son
   * compte. Les références sont lues dans le catalogue PostgreSQL pour ne rien oublier.
   */
  private async hasLinkedData(userId: number, trx: TransactionClientContract): Promise<boolean> {
    const references = await trx.rawQuery<{ rows: Array<{ tbl: string; col: string }> }>(
      `SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
         FROM pg_constraint c
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass`
    )
    for (const { tbl, col } of references.rows) {
      if (OWN_RECORD_TABLES.includes(tbl)) continue
      const found = await trx.rawQuery('SELECT 1 FROM ?? WHERE ?? = ? LIMIT 1', [tbl, col, userId])
      if (found.rows.length > 0) return true
    }
    return false
  }

  /**
   * Relit `target` dans une transaction, sous le verrou de son cabinet : licences et
   * dernier admin sont comptés puis écrits sans qu'une autre requête s'intercale (#173).
   */
  private async underLock<T>(
    target: User,
    work: (
      user: User,
      organization: Organization | null,
      trx: TransactionClientContract
    ) => Promise<T>
  ): Promise<T> {
    return db.transaction(async (trx) => {
      const organization = await lockOrganization(trx, target.organizationId)
      const user = await User.find(target.id, { client: trx })
      if (!user) throw new SuperAdminUserNotFoundError()
      return work(user, organization, trx)
    })
  }

  private assertNotLocked(actor: User, user: User) {
    if (user.id === actor.id || user.role === USERS_ROLES.SUPER_ADMIN) {
      throw new SuperAdminUserLockedError()
    }
  }

  /** Utilisateur d'une organisation cliente ; plateforme ou inconnu → 404. */
  private async findInScope(userId: number): Promise<User> {
    const platformOrganizationId = await this.platformOrganizationService.getId()
    const user = await User.query()
      .where('id', userId)
      .where('organizationId', '!=', platformOrganizationId)
      .first()
    if (!user) throw new SuperAdminUserNotFoundError()
    return user
  }
}
