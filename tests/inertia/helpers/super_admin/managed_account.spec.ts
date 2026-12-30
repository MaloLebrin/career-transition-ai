import { describe, expect, test } from 'vitest'
import { isManagedBySuperAdmin } from '#shared/helpers/super_admin/managed_account'
import { USERS_ROLES, userRolesValues, type UserRole } from '#shared/types/advisor/roles'

const PLATFORM = 1
const CLIENT = 2
const managedRoles = (organizationId: number): UserRole[] =>
  userRolesValues.filter((role) => isManagedBySuperAdmin(PLATFORM, { id: 9, role, organizationId }))

describe('isManagedBySuperAdmin (#229)', () => {
  test('cabinet client : tous les rôles sauf super admin', () => {
    expect(managedRoles(CLIENT).sort()).toEqual(
      userRolesValues.filter((role) => role !== USERS_ROLES.SUPER_ADMIN).sort()
    )
  })

  test('organisation plateforme : les particuliers seulement', () => {
    expect(managedRoles(PLATFORM)).toEqual([USERS_ROLES.EMPLOYEE])
  })
})
