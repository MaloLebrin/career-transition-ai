import type { EmployeeDto } from '#dtos/employee_dto'
import { mapEmployee } from '#mappers/employee_mapper'
import { CandidateArchivedError } from '#exceptions/auth_errors'
import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import EmailAlreadyUsedException from '#exceptions/email_already_used_exception'
import EmployeeAlreadyExistsException from '#exceptions/employee_already_exists_exception'
import {
  EmployeeAlreadyOnboardedError,
  EmployeeArchivedError,
  EmployeeNotFoundError,
  EmployeeStatusLockedError,
  EMPLOYEE_STATUS_LOCKED_MESSAGES,
} from '#exceptions/employee_errors'
import { CandidateLicenseLimitReachedError } from '#exceptions/team_errors'
import Employee from '#models/employee'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import User from '#models/user'
import { AdvisorAssignmentService, employeeAdvisor } from '#services/advisor_assignment_service'
import { OnboardingMailService } from '#services/onboarding_mail_service'
import {
  FRENCH_NAME_ORDER,
  followedEmployeesScope,
  teamEmployeeScope,
  unarchivedEmployeesScope,
  withoutActiveAdvisorScope,
} from '#services/team_employee_scope_service'
import { UserEmailService } from '#services/user_email_service'
import {
  EMPLOYEE_ADVISOR_FILTERS,
  EMPLOYEE_STATUS_FILTERS,
  EMPLOYEES_STATUS,
  type EmployeeTrackingStatus,
} from '#shared/constants/employee'
import { isAccessClosedByArchive } from '#shared/helpers/employee/archive'
import {
  canChangeTrackingStatus,
  isTrackingStatus,
  restoredStatus,
} from '#shared/helpers/employee/tracking_status'
import { MAX_LICENSES_CANDIDATES } from '#shared/constants/organisation'
import { LIST_PAGE_SIZE } from '#shared/constants/pagination'
import type { EmployeeListParams, EmployeeListPage } from '#shared/types/employee/list'
import Organization from '#models/organization'
import { lockOrganization } from '#utils/organization_lock'
import { forNoKeyUpdate } from '#utils/row_lock'
import { paginationMeta, whereAnyColumnContains } from '#utils/pagination'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type {
  CreateEmployeeInput,
  CreateEmployeeOptions,
  UpdateEmployeeInput,
} from '#shared/types/employee/inputs'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

function randomPassword(): string {
  return Math.random().toString(36).slice(-16) + Date.now().toString(36)
}

@inject()
export class EmployeesService {
  private readonly assignments = new AdvisorAssignmentService()

  constructor(
    private onboardingMailService: OnboardingMailService,
    private userEmails: UserEmailService = new UserEmailService()
  ) {}

  /** Fiche d'un candidat dans le périmètre de l'équipe, sinon 404. */
  public async findForTeam(user: User, id: number): Promise<Employee> {
    const employee = await Employee.query().where('id', id).where(teamEmployeeScope(user)).first()
    if (!employee) throw new EmployeeNotFoundError()
    return employee
  }

  /**
   * Archive la fiche (statut `archived`) : réversible, aucune donnée supprimée.
   * Coupe la connexion et les notifications du candidat, sauf particulier
   * (`CandidateArchiveService`, #213) : le statut suffit, le compte n'est pas touché.
   */
  public async archive(employee: Employee): Promise<void> {
    await db.transaction(async (trx) => {
      const fresh = await this.lockSheet(employee, trx)
      // Archiver deux fois n'efface pas le statut à rendre (#228).
      if (fresh.status === EMPLOYEES_STATUS.ARCHIVED) return
      const statusBeforeArchive = isTrackingStatus(fresh.status) ? fresh.status : null
      await fresh.merge({ status: EMPLOYEES_STATUS.ARCHIVED, statusBeforeArchive }).save()
    })
    await employee.refresh()
  }

  /**
   * Statut de suivi choisi par l'équipe : actif, en pause ou terminé (#228). Simple
   * étiquette : ni accès, ni notifications, ni licence. Fiche archivée ou en
   * onboarding → `EmployeeStatusLockedError`.
   */
  public async changeTrackingStatus(
    employee: Employee,
    status: EmployeeTrackingStatus
  ): Promise<void> {
    await db.transaction(async (trx) => {
      const fresh = await this.lockSheet(employee, trx)
      if (!canChangeTrackingStatus(fresh)) {
        throw new EmployeeStatusLockedError(
          fresh.status === EMPLOYEES_STATUS.ARCHIVED
            ? EMPLOYEE_STATUS_LOCKED_MESSAGES.ARCHIVED
            : EMPLOYEE_STATUS_LOCKED_MESSAGES.ONBOARDING
        )
      }
      await fresh.merge({ status }).save()
    })
    await employee.refresh()
  }

  /**
   * Sort la fiche des archives : `onboarding` tant que le compte n'est pas activé,
   * sinon le statut qu'elle avait (`restoredStatus`, #228).
   */
  public async restore(employee: Employee): Promise<void> {
    await db.transaction(async (trx) => {
      // Un double clic sur « Restaurer » attend la première requête, puis voit
      // la fiche déjà sortie des archives (#173).
      const fresh = await this.lockSheet(employee, trx)
      if (fresh.status !== EMPLOYEES_STATUS.ARCHIVED) return
      await this.openSheet(fresh, restoredStatus(fresh), trx)
    })
    await employee.refresh()
  }

  /**
   * Fin de l'onboarding du candidat : fiche `onboarded` et `active`. Onboarding déjà
   * terminé → statut inchangé (une requête rejouée ne sort pas la fiche des archives).
   * Fiche archivée entre-temps → `CandidateArchivedError`, fiche inchangée (#213) : seule la
   * restauration par le cabinet la rouvre. Un particulier archivé, lui, garde son accès.
   * Rend la fiche relue sous verrou, à utiliser pour la suite de `trx`.
   */
  public async completeOnboarding(
    employee: Employee,
    trx: TransactionClientContract
  ): Promise<Employee> {
    const fresh = await this.lockSheet(employee, trx)
    if (isAccessClosedByArchive(fresh)) throw new CandidateArchivedError()
    if (fresh.onboarded) return fresh
    await this.openSheet(fresh, EMPLOYEES_STATUS.ACTIVE, trx, { onboarded: true })
    return fresh
  }

  /**
   * Fiche relue sous verrou. Toujours le cabinet d'abord, la fiche ensuite, comme
   * `TeamMembersService.reassignCandidates` : l'ordre inverse peut s'interbloquer.
   */
  private async lockSheet(employee: Employee, trx: TransactionClientContract): Promise<Employee> {
    await this.lockCandidateSeats(employee.organizationId, trx)
    return forNoKeyUpdate(Employee.query({ client: trx }).where('id', employee.id)).firstOrFail()
  }

  /**
   * Seule sortie des archives ou de l'onboarding pour une fiche existante (#214). Une fiche
   * archivée ne compte pas dans `MAX_LICENSES_CANDIDATES` : l'en sortir reprend une
   * licence. `sheet` vient de `lockSheet`, dans la même transaction.
   */
  private async openSheet(
    sheet: Employee,
    status: EmployeeTrackingStatus | typeof EMPLOYEES_STATUS.ONBOARDING,
    trx: TransactionClientContract,
    changes: { onboarded?: true } = {}
  ): Promise<void> {
    if (sheet.status === EMPLOYEES_STATUS.ARCHIVED) {
      await this.assertCandidateSeatAvailable(sheet.organizationId, trx)
    }
    await sheet.merge({ ...changes, status, statusBeforeArchive: null }).save()
  }

  /**
   * Une page des candidats suivis (`followedEmployeesScope` : périmètre d'équipe, un
   * conseiller ne voit que les siens, fiches supprimées exclues — #176). Recherche (nom, e-mail) et statut côté base ; seul le
   * plan d'accompagnement est préchargé : la liste n'affiche que la progression.
   * L'admin du cabinet voit aussi le conseiller de chaque fiche et peut filtrer
   * dessus (#230) ; pour tout autre rôle, le filtre est ignoré.
   */
  public async listForTeam(
    user: User,
    params: EmployeeListParams
  ): Promise<EmployeeListPage<EmployeeDto>> {
    const showsAdvisor = await this.assignments.isCabinetAdmin(user)
    const advisorFilter = showsAdvisor ? params.advisor : null
    const query = Employee.query()
      .where(followedEmployeesScope(user))
      .if(params.status !== null, (q) =>
        params.status === EMPLOYEE_STATUS_FILTERS.UNARCHIVED
          ? q.where(unarchivedEmployeesScope)
          : q.where('status', params.status!)
      )
      .if(advisorFilter === EMPLOYEE_ADVISOR_FILTERS.MINE, (q) => q.where('advisorId', user.id))
      .if(advisorFilter === EMPLOYEE_ADVISOR_FILTERS.UNASSIGNED, (q) =>
        q.where(withoutActiveAdvisorScope)
      )
      .if(showsAdvisor, (q) => q.preload('advisor'))
      .preload('supportPlanSteps')
      .orderByRaw(FRENCH_NAME_ORDER)
      .orderBy('id', 'asc')
    whereAnyColumnContains(query, ['name', 'email'], params.search)

    const paginator = await query.paginate(params.page, LIST_PAGE_SIZE)
    return {
      items: paginator
        .all()
        .map((employee) =>
          showsAdvisor
            ? { ...mapEmployee(employee), advisor: employeeAdvisor(employee) }
            : mapEmployee(employee)
        ),
      pagination: paginationMeta(paginator, LIST_PAGE_SIZE),
      showsAdvisor,
    }
  }

  /**
   * (Re)sends the onboarding link for an existing employee.
   * - Ensures there is a linked User (creates one if missing)
   * - Creates a fresh onboarding token
   * - Sends/logs the onboarding email
   * Archived employee → `EmployeeArchivedError` (#213): restore the record first.
   */
  public async resendOnboardingLink(employee: Employee): Promise<void> {
    if (employee.status === EMPLOYEES_STATUS.ARCHIVED) throw new EmployeeArchivedError()
    if (employee.onboarded) {
      throw new EmployeeAlreadyOnboardedError()
    }

    let user: User | null = null

    if (employee.userId) {
      user = await User.query()
        .where('id', employee.userId)
        .where('organizationId', employee.organizationId)
        .first()
    }

    if (!user) {
      user = await this.reusableCandidateAccount(employee.email, employee.organizationId)
      if (user) await this.assertAccountNotLinkedElsewhere(user, employee)
    }

    if (!user) {
      const temporaryPassword = randomPassword()
      user = await this.userEmails.guardWrite(() =>
        User.create({
          organizationId: employee.organizationId,
          email: employee.email,
          name: employee.name,
          password: temporaryPassword,
          role: USERS_ROLES.EMPLOYEE,
        })
      )
    }

    if (!employee.userId) {
      employee.userId = user.id
      await employee.save()
    }

    const token = await OnboardingToken.createForUser(user.id, {
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
    })
    await this.onboardingMailService.sendSetPasswordLink({ user, token })
  }

  /**
   * Compte déjà porteur de l'adresse d'un candidat à inviter. L'adresse est
   * unique sur toute la plateforme, casse ignorée (#169) : un compte candidat
   * du même cabinet est réutilisé ; un compte d'une autre organisation, ou
   * qui n'est pas un compte candidat, refuse l'invitation
   * (`EmailAlreadyUsedException`, 409) au lieu de créer un doublon.
   */
  private async reusableCandidateAccount(
    email: string,
    organizationId: number
  ): Promise<User | null> {
    const account = await this.userEmails.findByEmail(email)
    if (!account) return null
    if (account.organizationId !== organizationId || account.role !== USERS_ROLES.EMPLOYEE) {
      throw new EmailAlreadyUsedException()
    }
    return account
  }

  /**
   * `employees.user_id` est unique : un compte déjà rattaché à une autre fiche
   * ne peut pas l'être à celle-ci (409 au lieu d'une violation de contrainte).
   */
  private async assertAccountNotLinkedElsewhere(account: User, employee: Employee): Promise<void> {
    const other = await Employee.query()
      .where('userId', account.id)
      .whereNot('id', employee.id)
      .first()
    if (other) throw new EmployeeAlreadyExistsException(other)
  }

  /**
   * Plafond `MAX_LICENSES_CANDIDATES` de fiches par cabinet (#71), fiches
   * archivées exclues. L'organisation plateforme (particuliers B2C) n'est pas limitée.
   *
   * Prend le verrou de l'organisation dans `trx` (#173) : l'appelant crée ou
   * restaure ensuite la fiche dans cette même transaction, si bien que deux
   * requêtes simultanées ne prennent jamais ensemble la dernière licence.
   * Sans `trx`, simple contrôle (aucune écriture à protéger).
   */
  public async assertCandidateSeatAvailable(
    organizationId: number,
    trx?: TransactionClientContract
  ): Promise<void> {
    if (!trx) {
      return db.transaction((own) => this.assertCandidateSeatAvailable(organizationId, own))
    }
    if (!(await this.lockCandidateSeats(organizationId, trx))) return
    const row = await Employee.query({ client: trx })
      .where('organizationId', organizationId)
      .whereNot('status', EMPLOYEES_STATUS.ARCHIVED)
      .count('* as total')
      .first()
    if (Number(row?.$extras.total ?? 0) >= MAX_LICENSES_CANDIDATES) {
      throw new CandidateLicenseLimitReachedError(MAX_LICENSES_CANDIDATES)
    }
  }

  /** Verrouille les licences du cabinet ; `false` pour la plateforme, sans limite donc sans verrou. */
  private async lockCandidateSeats(
    organizationId: number,
    trx: TransactionClientContract
  ): Promise<boolean> {
    const organization = await Organization.find(organizationId, { client: trx })
    if (!organization || organization.isPlatform) return false
    await lockOrganization(trx, organizationId)
    return true
  }

  public async create(
    input: CreateEmployeeInput,
    options?: CreateEmployeeOptions
  ): Promise<EmployeeDto> {
    const sendInvite = options?.sendInvite ?? false

    let existingUser: User | null = null
    if (sendInvite) {
      existingUser = await this.reusableCandidateAccount(input.email, input.organizationId)

      if (existingUser) {
        // Une fiche existe déjà pour ce compte (ou cet email) dans l'organisation :
        // on n'en crée pas une seconde (`employees.user_id` est unique). Si le
        // candidat n'a pas fini son onboarding, le conseiller renvoie le lien
        // depuis sa fiche (`resendOnboardingLink`).
        const userId = existingUser.id
        const existingEmployee = await Employee.query()
          .where('organizationId', input.organizationId)
          .where((q) =>
            q
              .where('userId', userId)
              .orWhereRaw('lower(email) = ?', [UserEmailService.normalize(input.email)])
          )
          .first()

        if (existingEmployee) {
          throw new EmployeeAlreadyExistsException(existingEmployee)
        }
      }
    }

    // Licence, compte et fiche en une transaction, sous le verrou de
    // l'organisation (#173) ; le lien d'onboarding n'est envoyé qu'une fois la
    // fiche enregistrée, jamais pour une création avortée.
    const { employee, user } = await this.userEmails.guardWrite(() =>
      db.transaction(async (trx) => {
        await this.assertCandidateSeatAvailable(input.organizationId, trx)
        let account: User | null = existingUser
        if (sendInvite && !account) {
          // Aucun utilisateur encore existant : on crée le compte.
          account = await User.create(
            {
              organizationId: input.organizationId,
              email: input.email,
              name: input.name,
              password: randomPassword(),
              role: USERS_ROLES.EMPLOYEE,
            },
            { client: trx }
          )
        }

        const created = await Employee.create(
          {
            organizationId: input.organizationId,
            advisorId: input.advisorId ?? null,
            userId: account?.id ?? null,
            name: input.name,
            email: input.email,
            currentRole: input.currentRole ?? '',
            targetRole: input.targetRole ?? null,
            summary: input.summary ?? null,
            advisorNotes: null,
            // `active` seulement à la fin de l'onboarding (`completeOnboarding`, #220).
            status: EMPLOYEES_STATUS.ONBOARDING,
            onboarded: false,
          },
          { client: trx }
        )

        return { employee: created, user: account }
      })
    )

    if (sendInvite && user) {
      // Compte neuf, ou compte existant sans fiche candidat : nouveau token + lien.
      const token = await OnboardingToken.createForUser(user.id, {
        purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
      })
      await this.onboardingMailService.sendSetPasswordLink({ user, token })
    }

    await employee.load('skills', (q) => q.pivotColumns(['level']))
    await employee.load('experiences')
    await employee.load('educations')
    await employee.load('exerciseResults')
    await employee.load('supportPlanSteps')

    return mapEmployee(employee)
  }

  /**
   * Find the employee record linked to the given user, or null when the user has none
   * (e.g. an advisor or admin).
   */
  public async findEmployeeForUser(
    user: User,
    options: { withAdvisor?: boolean } = {}
  ): Promise<Employee | null> {
    // TODO: optimise this function
    const query = Employee.query()
      .where('userId', user.id)
      .where('organizationId', user.organizationId)
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('experiences')
      .preload('educations')
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))
    if (options.withAdvisor) {
      // Accueil B2C (#100) : « Votre expert : X » — le nom seul est exposé.
      query.preload('advisor', (q) => q.select('id', 'name'))
    }
    return query.first()
  }

  /**
   * Get the employee record linked to the given user (candidate self-service).
   */
  public async getEmployeeForUser(user: User): Promise<Employee> {
    const employee = await this.findEmployeeForUser(user)

    if (!employee) {
      throw new CandidateProfileNotFoundError()
    }

    return employee
  }

  /**
   * Champs libres d'une fiche modifiés par l'équipe (`applyUpdate`). Hors
   * périmètre → `firstOrFail`, donc la page 404.
   */
  public async updateForTeam(
    user: User,
    employeeId: number,
    payload: UpdateEmployeeInput
  ): Promise<void> {
    const employee = await Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(user))
      .firstOrFail()
    await this.applyUpdate(employee, payload).save()
  }

  /**
   * Champs libres de la fiche. Statut et onboarding : `archive`, `restore`, `completeOnboarding` (#214).
   * Champ absent (`undefined`) : conservé ; champ facultatif vidé (`null`) : effacé (#226).
   */
  public applyUpdate(employee: Employee, payload: UpdateEmployeeInput): Employee {
    employee.merge({
      advisorNotes: payload.advisorNotes ?? employee.advisorNotes,
      targetRole:
        payload.targetRole === undefined ? employee.targetRole : payload.targetRole || null,
      summary: payload.summary === undefined ? employee.summary : payload.summary || null,
      name: payload.name ?? employee.name,
      // Colonne non nulle : un poste actuel effacé est une chaîne vide.
      currentRole:
        payload.currentRole === undefined ? employee.currentRole : (payload.currentRole ?? ''),
    })

    return employee
  }
}
