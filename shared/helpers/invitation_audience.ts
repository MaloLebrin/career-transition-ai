import { USERS_ROLES, type UserRole } from '#shared/types/advisor/roles'

/** À qui s'adresse un lien d'activation : le conseil affiché quand il ne sert plus en dépend. */
export const INVITATION_AUDIENCES = {
  CANDIDATE: 'candidate',
  TEAM: 'team',
} as const
export type InvitationAudience = (typeof INVITATION_AUDIENCES)[keyof typeof INVITATION_AUDIENCES]

/** Public d'un lien d'après le rôle de l'invité ; rôle inconnu (lien inconnu) → `null`. */
export function invitationAudience(role: UserRole | null | undefined): InvitationAudience | null {
  if (!role) return null
  return role === USERS_ROLES.EMPLOYEE ? INVITATION_AUDIENCES.CANDIDATE : INVITATION_AUDIENCES.TEAM
}
