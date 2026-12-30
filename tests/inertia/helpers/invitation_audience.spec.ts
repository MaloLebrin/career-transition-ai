import { INVITATION_AUDIENCES, invitationAudience } from '#shared/helpers/invitation_audience'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { describe, expect, test } from 'vitest'

describe('invitationAudience', () => {
  test('un candidat, ou l’équipe pour tout autre rôle', () => {
    expect(invitationAudience(USERS_ROLES.EMPLOYEE)).toBe(INVITATION_AUDIENCES.CANDIDATE)
    for (const role of [
      USERS_ROLES.ADVISOR,
      USERS_ROLES.ADMIN,
      USERS_ROLES.EXPERT,
      USERS_ROLES.SUPER_ADMIN,
    ]) {
      expect(invitationAudience(role)).toBe(INVITATION_AUDIENCES.TEAM)
    }
  })

  test('rôle inconnu : aucun public', () => {
    expect(invitationAudience(null)).toBeNull()
    expect(invitationAudience(undefined)).toBeNull()
  })
})
