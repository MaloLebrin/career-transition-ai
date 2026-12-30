import type { AdvisorDto, OrganizationDto } from '#dtos/organization_dto'
import { OrganizationNotFoundError } from '#exceptions/organization_errors'
import Employee from '#models/employee'
import Organization from '#models/organization'
import User from '#models/user'
import { updateOrganization } from '#services/organization_identity_service'
import { userToAdvisorDto } from '#shared/helpers/advisor/mappers'
import { mapOrganization } from '#shared/helpers/organization/mappers'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { OrganizationIdentityInput } from '#shared/types/organization/identity'
import db from '@adonisjs/lucid/services/db'

export class OrganizationsService {
  public async getById(id: number): Promise<OrganizationDto | null> {
    const org = await Organization.find(id)
    return org ? mapOrganization(org) : null
  }

  /** Met à jour l'organisation `organizationId` (celle de l'utilisateur connecté) ; absente → 404. */
  public async update(
    organizationId: number,
    input: OrganizationIdentityInput
  ): Promise<OrganizationDto> {
    const org = await db.transaction((trx) =>
      updateOrganization(
        trx,
        async () => {
          const current = await Organization.find(organizationId, { client: trx })
          if (!current) throw new OrganizationNotFoundError()
          return current
        },
        input
      )
    )
    return mapOrganization(org)
  }

  public async listAdvisors(organizationId: number): Promise<AdvisorDto[]> {
    const users = await User.query()
      .where('organizationId', organizationId)
      .whereIn('role', [USERS_ROLES.ADMIN, USERS_ROLES.ADVISOR, USERS_ROLES.EXPERT])
      .orderBy('id', 'asc')
    const counts = await Employee.query()
      .where('organizationId', organizationId)
      .whereNotNull('advisorId')
      .whereNull('deletedAt')
      .groupBy('advisorId')
      .select('advisorId')
      .count('* as total')
    const countByAdvisor = new Map(
      counts.map((row) => [Number(row.advisorId), Number(row.$extras.total)])
    )
    return users.map((user) => ({
      ...userToAdvisorDto(user),
      candidatesCount: countByAdvisor.get(user.id) ?? 0,
    }))
  }
}
