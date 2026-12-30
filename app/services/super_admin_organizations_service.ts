import {
  OrganizationNotEmptyError,
  OrganizationNotFoundError,
  PlatformOrganizationLockedError,
} from '#exceptions/organization_errors'
import OrganizationNameAlreadyUsedException from '#exceptions/organization_name_already_used_exception'
import Employee from '#models/employee'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import Organization from '#models/organization'
import User from '#models/user'
import { clientOrganizationsScope } from '#services/client_scope_service'
import { OnboardingMailService } from '#services/onboarding_mail_service'
import { UserEmailService } from '#services/user_email_service'
import { LIST_PAGE_SIZE } from '#shared/constants/pagination'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { Paginated } from '#shared/types/pagination'
import type {
  OrganizationDetail,
  OrganizationListItem,
  OrganizationListParams,
  OrganizationUpdateInput,
  ClientOrganizationOption,
} from '#shared/types/super_admin/lists'
import { isForeignKeyViolation } from '#utils/foreign_key_violation'
import { lockOrganization } from '#utils/organization_lock'
import { containsPattern, paginationMeta } from '#utils/pagination'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import crypto from 'node:crypto'

/** Plus grand identifiant PostgreSQL `integer` : au-delà, une recherche par id ferait échouer la requête. */
const MAX_INT = 2147483647

type CreateOrganizationWithOwnerInput = {
  organizationName: string
  organizationSlug?: string
  ownerName: string
  ownerEmail: string
}

@inject()
export class SuperAdminOrganizationsService {
  constructor(
    private onboardingMailService: OnboardingMailService,
    private userEmails: UserEmailService = new UserEmailService()
  ) {}

  /**
   * Une page des organisations clientes (hors organisation plateforme). Recherche par nom,
   * slug ou identifiant ; `minEmployees` filtre sur le nombre de candidats. Les compteurs sont
   * calculés en base (`withCount`) : aucune organisation n'est chargée avec tous ses membres.
   */
  public async list(
    platformOrganizationId: number,
    params: OrganizationListParams
  ): Promise<Paginated<OrganizationListItem>> {
    const query = Organization.query()
      .where(clientOrganizationsScope(platformOrganizationId))
      .withCount('users', (q) => q.as('usersCount'))
      .withCount('employees', (q) => q.as('employeesCount'))
      .orderBy([
        { column: 'name', order: 'asc' },
        { column: 'id', order: 'asc' },
      ])
      .if(params.minEmployees !== null, (q) =>
        q.whereRaw(
          '(SELECT COUNT(*) FROM employees WHERE employees.organization_id = organizations.id) >= ?',
          [params.minEmployees!]
        )
      )
    if (params.search) {
      const pattern = containsPattern(params.search)
      const numericId = /^\d+$/.test(params.search) ? Number(params.search) : null
      query.where((builder) => {
        builder.whereILike('name', pattern).orWhereILike('slug', pattern)
        if (numericId !== null && numericId <= MAX_INT) builder.orWhere('id', numericId)
      })
    }

    const paginator = await query.paginate(params.page, LIST_PAGE_SIZE)
    const organizations = paginator.all()
    const owners = await this.ownersOf(organizations.map((org) => org.id))

    return {
      items: organizations.map((org) => ({
        id: org.id,
        name: org.name,
        slug: org.slug,
        ownerId: owners.get(org.id) ?? null,
        usersCount: Number(org.$extras.usersCount),
        employeesCount: Number(org.$extras.employeesCount),
        createdAt: org.createdAt?.toISO() ?? null,
      })),
      pagination: paginationMeta(paginator, LIST_PAGE_SIZE),
    }
  }

  /**
   * Fiche d'une organisation cliente avec ses membres. L'organisation plateforme et un
   * identifiant inconnu donnent la même 404.
   */
  public async show(platformOrganizationId: number, id: number): Promise<OrganizationDetail> {
    const organization = await this.findClient(platformOrganizationId, id)
    const [members, employeesCount] = await Promise.all([
      User.query().where('organizationId', organization.id).orderBy('id', 'asc'),
      Employee.query().where('organizationId', organization.id).count('* as total'),
    ])

    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      createdAt: organization.createdAt?.toISO() ?? null,
      usersCount: members.length,
      employeesCount: Number(employeesCount[0].$extras.total || 0),
      members: members.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        onboardingCompleted: user.onboardingCompletedAt !== null,
        disabledAt: user.disabledAt?.toISO() ?? null,
      })),
    }
  }

  /** Renomme une organisation cliente (nom unique, slug facultatif). */
  public async update(
    platformOrganizationId: number,
    id: number,
    input: OrganizationUpdateInput
  ): Promise<Organization> {
    const organization = await this.findClient(platformOrganizationId, id)
    const name = input.name.trim()

    const sameName = await Organization.query()
      .whereRaw('LOWER(name) = ?', [name.toLowerCase()])
      .whereNot('id', organization.id)
      .first()
    if (sameName) throw new OrganizationNameAlreadyUsedException()

    organization.name = name
    if (input.slug?.trim()) organization.slug = input.slug.trim()
    await organization.save()
    return organization
  }

  /** Organisations clientes (hors plateforme) pour un sélecteur, triées par nom. */
  public async clientOptions(platformOrganizationId: number): Promise<ClientOrganizationOption[]> {
    const organizations = await Organization.query()
      .where('id', '!=', platformOrganizationId)
      .orderBy('name', 'asc')
      .select('id', 'name', 'slug')
    return organizations.map((org) => ({ id: org.id, name: org.name, slug: org.slug }))
  }

  /**
   * Supprime une organisation vide. Inconnue → 404, plateforme → 422, encore des
   * comptes ou des candidats (clés étrangères en RESTRICT) → 409. Le compte et la
   * suppression se font sous le verrou de l'organisation (`lockOrganization`), que
   * prennent les écritures soumises aux licences. Une insertion qui ne le prend
   * pas peut encore se glisser entre les deux : la clé étrangère refuse alors la
   * suppression (23503), traduite aussi en 409.
   */
  public async destroy(id: number): Promise<void> {
    try {
      await db.transaction(async (trx) => {
        const organization = await lockOrganization(trx, id)
        if (!organization) throw new OrganizationNotFoundError()
        if (organization.isPlatform) throw new PlatformOrganizationLockedError()

        const [users, employees] = await Promise.all([
          User.query({ client: trx }).where('organizationId', id).count('* as total'),
          Employee.query({ client: trx }).where('organizationId', id).count('* as total'),
        ])
        if (Number(users[0].$extras.total) > 0 || Number(employees[0].$extras.total) > 0) {
          throw new OrganizationNotEmptyError()
        }
        await organization.delete()
      })
    } catch (error) {
      // Membre inséré entre le compte et la suppression par un chemin qui ne prend
      // pas le verrou : la clé étrangère RESTRICT refuse la suppression (23503).
      if (isForeignKeyViolation(error)) throw new OrganizationNotEmptyError()
      throw error
    }
  }

  private async findClient(platformOrganizationId: number, id: number): Promise<Organization> {
    const organization = await Organization.query()
      .where('id', id)
      .where('id', '!=', platformOrganizationId)
      .first()
    if (!organization) throw new OrganizationNotFoundError()
    return organization
  }

  /** Propriétaire de chaque organisation : premier admin, à défaut premier compte créé. */
  private async ownersOf(organizationIds: number[]): Promise<Map<number, number>> {
    const owners = new Map<number, number>()
    if (organizationIds.length === 0) return owners
    const users = await User.query()
      .whereIn('organizationId', organizationIds)
      .select('id', 'organizationId', 'role')
      .orderBy('id', 'asc')
    const firstAdmin = new Map<number, number>()
    for (const user of users) {
      if (!owners.has(user.organizationId)) owners.set(user.organizationId, user.id)
      if (user.role === USERS_ROLES.ADMIN && !firstAdmin.has(user.organizationId)) {
        firstAdmin.set(user.organizationId, user.id)
      }
    }
    for (const [organizationId, adminId] of firstAdmin) owners.set(organizationId, adminId)
    return owners
  }

  public async createOrganizationWithOwner(input: CreateOrganizationWithOwnerInput): Promise<{
    organization: Organization
    owner: User
    token: OnboardingToken
  }> {
    const organizationName = input.organizationName.trim()
    const ownerName = input.ownerName.trim()
    const ownerEmail = input.ownerEmail.trim()

    const emailField = { field: 'ownerEmail' }
    await this.userEmails.assertAvailable(ownerEmail, emailField)

    const existingOrg = await Organization.findBy('name', organizationName)
    if (existingOrg) {
      throw new OrganizationNameAlreadyUsedException()
    }

    const trx = await db.transaction()
    let organization!: Organization
    let owner!: User
    let token!: OnboardingToken

    try {
      organization = await Organization.create(
        {
          name: organizationName,
          slug: input.organizationSlug?.trim() || undefined,
        },
        { client: trx }
      )

      const temporaryPassword = crypto.randomBytes(32).toString('hex')
      owner = await this.userEmails.guardWrite(
        () =>
          User.create(
            {
              organizationId: organization.id,
              email: ownerEmail,
              name: ownerName,
              password: temporaryPassword,
              role: USERS_ROLES.ADMIN,
            },
            { client: trx }
          ),
        emailField
      )

      token = await OnboardingToken.createForUser(owner.id, {
        purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
        client: trx,
      })

      await trx.commit()
    } catch (err) {
      await trx.rollback()
      throw err
    }

    await this.onboardingMailService.sendSetPasswordLink({
      user: owner,
      token,
    })

    return { organization, owner, token }
  }
}
