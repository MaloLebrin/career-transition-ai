import type { AdvisorDto, OrganizationDto } from '#dtos/organization_dto'
import { OrganizationNotFoundError } from '#exceptions/organization_errors'
import Organization from '#models/organization'
import User from '#models/user'
import { userToAdvisorDto } from '#shared/helpers/advisor/mappers'
import { mapOrganization } from '#shared/helpers/organization/mappers'
import { USERS_ROLES } from '#shared/types/advisor/roles'

type UpdateOrganizationInput = {
  name?: string
  slug?: string
}

export class OrganizationsService {
  public async getById(id: number): Promise<OrganizationDto | null> {
    const org = await Organization.find(id)
    return org ? mapOrganization(org) : null
  }

  /** Met à jour l'organisation `organizationId` (celle de l'utilisateur connecté) ; absente → 404. */
  public async update(
    organizationId: number,
    input: UpdateOrganizationInput
  ): Promise<OrganizationDto> {
    const org = await Organization.find(organizationId)
    if (!org) throw new OrganizationNotFoundError()
    org.merge({
      name: input.name ?? org.name,
      slug: input.slug ?? org.slug,
    })
    await org.save()
    return mapOrganization(org)
  }

  public async listAdvisors(organizationId: number): Promise<AdvisorDto[]> {
    const users = await User.query()
      .where('organizationId', organizationId)
      .whereIn('role', [USERS_ROLES.ADMIN, USERS_ROLES.ADVISOR, USERS_ROLES.EXPERT])
      .orderBy('id', 'asc')
    return users.map(userToAdvisorDto)
  }
}
