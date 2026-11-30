import { parseListParams } from '#shared/helpers/pagination'
import { USERS_ROLES, type UserRole } from '#shared/types/advisor/roles'
import type { ExerciseUsageParams } from '#shared/types/super_admin/exercise_usage'
import type { OrganizationListParams, UserListParams } from '#shared/types/super_admin/lists'

/** `?page=&search=&minEmployees=` des organisations ; seuil entier ≥ 1, sinon pas de filtre. */
export function parseOrganizationListParams(qs: Record<string, unknown>): OrganizationListParams {
  const min = Number.parseInt(String(qs.minEmployees ?? ''), 10)
  return { ...parseListParams(qs), minEmployees: Number.isInteger(min) && min > 0 ? min : null }
}

/** `?page=&search=&role=` des utilisateurs ; rôle inconnu ignoré. */
export function parseUserListParams(qs: Record<string, unknown>): UserListParams {
  const role = Object.values(USERS_ROLES).includes(qs.role as UserRole)
    ? (qs.role as UserRole)
    : null
  return { ...parseListParams(qs), role }
}

/**
 * `?from=&to=&organizationId=` de l'usage des exercices ; une date vide prend la
 * valeur par défaut fournie (période des 30 derniers jours côté contrôleur), un
 * identifiant non entier positif est ignoré.
 */
export function parseExerciseUsageParams(
  qs: Record<string, unknown>,
  defaults: { from: string; to: string }
): ExerciseUsageParams {
  const text = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null)
  const organizationId = Number(text(qs.organizationId))
  return {
    from: text(qs.from) ?? defaults.from,
    to: text(qs.to) ?? defaults.to,
    organizationId: Number.isInteger(organizationId) && organizationId > 0 ? organizationId : null,
  }
}
