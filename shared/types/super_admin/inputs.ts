import type { SuperAdminCreatableRole } from '#shared/constants/roles'

/** Compte créé par le super admin (`SuperAdminUsersService.createUserWithInvite`). */
export type CreatePlatformUserInput = {
  organizationId: number
  name: string
  email: string
  role: SuperAdminCreatableRole
  /** Organisation plateforme du super admin : interdite comme cible de création… */
  platformOrganizationId: number
  /** …sauf pour l'équipe interne (`PlatformTeamService.invite`, #105). */
  allowPlatformOrganization?: boolean
}

/** Cabinet et son premier administrateur (`createOrganizationWithOwner`). */
export type CreateOrganizationWithOwnerInput = {
  organizationName: string
  organizationSlug?: string
  ownerName: string
  ownerEmail: string
}
