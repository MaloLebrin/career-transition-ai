import type User from '#models/user'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { USERS_ROLES } from '#shared/types/advisor/roles'

/**
 * Périmètre des fiches candidat visibles par un membre d'équipe, à passer à
 * `Employee.query().where(teamEmployeeScope(user))`.
 *
 * Toujours borné à `user.organizationId` (autre organisation → 404). Dans
 * l'organisation plateforme, qui porte aussi les particuliers B2C, un
 * conseiller ou un expert ne voit que les candidats qui lui sont assignés
 * (`employees.advisor_id`) ; l'admin garde la vue d'ensemble. Hors plateforme,
 * le comportement reste celui du cabinet (toute l'organisation).
 */
export function teamEmployeeScope(user: Pick<User, 'id' | 'role' | 'organizationId'>) {
  const restricted = user.role === USERS_ROLES.ADVISOR || user.role === USERS_ROLES.EXPERT
  return (query: any) => {
    query.where('organizationId', user.organizationId)
    if (restricted) {
      query.where((scope: any) =>
        scope
          .where('advisorId', user.id)
          .orWhereRaw(
            'NOT EXISTS (SELECT 1 FROM organizations WHERE organizations.id = employees.organization_id AND organizations.is_platform = true)'
          )
      )
    }
  }
}

/**
 * Fiches suivies par un membre d'équipe (#176) : `teamEmployeeScope`, restreint
 * à ses propres candidats pour un conseiller, fiches supprimées exclues. Un seul
 * périmètre pour l'accueil, la barre latérale et la liste paginée : le total
 * « Voir les N candidats » est celui de la liste vers laquelle le lien mène.
 */
export function followedEmployeesScope(user: Pick<User, 'id' | 'role' | 'organizationId'>) {
  const team = teamEmployeeScope(user)
  return (query: any) => {
    team(query)
    query.whereNull('deletedAt')
    if (user.role === USERS_ROLES.ADVISOR) query.where('advisorId', user.id)
  }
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
