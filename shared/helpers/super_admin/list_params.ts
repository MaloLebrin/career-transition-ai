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

/** Date calendaire `YYYY-MM-DD` existante (`2026-02-30` refusée). */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/**
 * `?from=&to=&organizationId=` de l'usage des exercices. Une date absente ou
 * qui n'est pas une date calendaire `YYYY-MM-DD` prend la valeur par défaut
 * fournie (les 30 derniers jours côté contrôleur) : elle part dans une requête
 * SQL et dans le nom du fichier CSV, une saisie libre y ferait une 500 ou
 * glisserait un guillemet dans l'en-tête (#181). Un identifiant non entier
 * positif est ignoré.
 */
export function parseExerciseUsageParams(
  qs: Record<string, unknown>,
  defaults: { from: string; to: string }
): ExerciseUsageParams {
  const organizationId =
    typeof qs.organizationId === 'string' && /^\d+$/.test(qs.organizationId)
      ? Number(qs.organizationId)
      : 0
  return {
    from: isCalendarDate(qs.from) ? qs.from : defaults.from,
    to: isCalendarDate(qs.to) ? qs.to : defaults.to,
    organizationId:
      Number.isSafeInteger(organizationId) && organizationId > 0 ? organizationId : null,
  }
}
