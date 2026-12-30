export const USERS_ROLES = {
  ADVISOR: 'advisor',
  EMPLOYEE: 'employee',
  ADMIN: 'admin',
  EXPERT: 'expert',
  SUPER_ADMIN: 'super_admin',
} as const

export type UserRole = (typeof USERS_ROLES)[keyof typeof USERS_ROLES]

export const userRolesValues = Object.values(USERS_ROLES)
export interface Advisor {
  id: number
  organizationId: number
  email: string
  name: string
  role: UserRole
  /** ISO, `null`/absent tant que le compte est actif. */
  disabledAt?: string | null
  /** Fiches dont il est le conseiller : à réassigner quand le compte est désactivé (#216). */
  candidatesCount?: number
}
