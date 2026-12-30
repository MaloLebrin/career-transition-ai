import type { UserListRoleFilter } from '#shared/constants/roles'
import type { UserRole } from '#shared/types/advisor/roles'
import type { ListParams } from '#shared/types/pagination'

/** Paramètres de la liste des organisations clientes (`?page=&search=&minEmployees=`). */
export interface OrganizationListParams extends ListParams {
  /** Nombre minimal de candidats ; `null` = pas de filtre. */
  minEmployees: number | null
}

export interface OrganizationListItem {
  id: number
  name: string
  slug: string
  /**
   * Premier administrateur actif (`organizationOwnerIds`) : cible de la prise d'identité et du
   * lien de réinitialisation. `null` = aucun administrateur actif.
   */
  ownerId: number | null
  usersCount: number
  employeesCount: number
  createdAt: string | null
}

/** Paramètres de la liste des utilisateurs (`?page=&search=&role=`). */
export interface UserListParams extends ListParams {
  /** Rôle filtré ; `null` = tous. */
  role: UserListRoleFilter | null
}

export interface UserListItem {
  id: number
  name: string
  email: string
  role: UserRole
  organization: { id: number; name: string } | null
  createdAt: string | null
  onboardingCompleted: boolean
  /** Compte désactivé (connexion refusée) ; `null` = actif. */
  disabledAt: string | null
}

/** Détail d'une organisation cliente pour le super admin. */
export interface OrganizationDetail {
  id: number
  name: string
  slug: string
  createdAt: string | null
  /** Même définition que dans la liste ; `null` = aucun administrateur actif. */
  ownerId: number | null
  usersCount: number
  employeesCount: number
  members: Array<{
    id: number
    name: string
    email: string
    role: UserRole
    onboardingCompleted: boolean
    disabledAt: string | null
  }>
}

export interface OrganizationUpdateInput {
  name: string
  slug?: string
}

export interface UserUpdateInput {
  name: string
  email: string
}

/** Option d'un sélecteur d'organisation. */
export interface OrganizationOption {
  id: number
  name: string
}

/** Organisation cliente proposée à la création d'un compte (modale des utilisateurs). */
export interface ClientOrganizationOption extends OrganizationOption {
  slug: string
}
