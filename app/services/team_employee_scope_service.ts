import type User from '#models/user'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { USERS_ROLES } from '#shared/types/advisor/roles'

/**
 * Périmètre des fiches candidat visibles par un membre d'équipe, à passer à
 * `Employee.query().where(teamEmployeeScope(user))`.
 *
 * Toujours borné à `user.organizationId` (autre organisation → 404). Un
 * conseiller ou un expert n'atteint que les candidats qui lui sont assignés
 * (`employees.advisor_id`), dans un cabinet comme sur la plateforme (#230) : le
 * candidat d'un collègue ou une fiche sans conseiller répond 404. L'admin garde
 * toute l'organisation.
 */
export function teamEmployeeScope(user: Pick<User, 'id' | 'role' | 'organizationId'>) {
  const restricted = user.role === USERS_ROLES.ADVISOR || user.role === USERS_ROLES.EXPERT
  return (query: any) => {
    query.where('organizationId', user.organizationId)
    if (restricted) query.where('advisorId', user.id)
  }
}

/**
 * Fiches suivies par un membre d'équipe (#176) : `teamEmployeeScope`, fiches
 * supprimées exclues. Un seul périmètre pour l'accueil, la barre latérale et la liste paginée : le total
 * « Voir les N candidats » est celui de la liste vers laquelle le lien mène.
 */
export function followedEmployeesScope(user: Pick<User, 'id' | 'role' | 'organizationId'>) {
  const team = teamEmployeeScope(user)
  return (query: any) => {
    team(query)
    query.whereNull('deletedAt')
  }
}

/**
 * Fiches sans conseiller actif (#230) : aucun conseiller, ou un compte
 * désactivé, supprimé, sans rôle d'équipe ou d'une autre organisation. Seul
 * l'admin y accède ; même définition que `teamRecipientIds`, qui le prévient.
 */
export function withoutActiveAdvisorScope(query: any) {
  query.whereNotExists((advisor: any) =>
    advisor
      .from('users')
      .whereColumn('users.id', 'employees.advisor_id')
      .whereColumn('users.organization_id', 'employees.organization_id')
      .whereIn('users.role', [USERS_ROLES.ADMIN, USERS_ROLES.ADVISOR, USERS_ROLES.EXPERT])
      .whereNull('users.disabled_at')
      .whereNull('users.deleted_at')
  )
}

/** Fiches non archivées : accueil conseiller et filtre `unarchived` de la liste (#220). */
export function unarchivedEmployeesScope(query: any) {
  query.whereNot('employees.status', EMPLOYEES_STATUS.ARCHIVED)
}

/**
 * Tri des noms à la française (ICU `fr-x-icu`), comme `localeCompare(…, 'fr')` :
 * la collation des bases (`C.UTF-8`, ou celle de musl sur `postgres:16-alpine`)
 * classerait « Émilie » après « Zoé ».
 */
export const FRENCH_NAME_ORDER = 'employees.name COLLATE "fr-x-icu" ASC'
