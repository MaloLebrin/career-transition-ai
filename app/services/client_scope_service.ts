/**
 * Périmètre « cabinets clients » du super admin (#220) : tout sauf l'organisation
 * plateforme (équipe interne, particuliers B2C). Partagé par les listes et par
 * les compteurs de l'accueil : un compteur donne le total de sa liste.
 *
 * `platformOrganizationId` vient de `PlatformOrganizationService.getId()`.
 */

/** Organisations clientes, à passer à `Organization.query().where(…)` (ou une jointure `organizations`). */
export function clientOrganizationsScope(platformOrganizationId: number) {
  return (query: any) => query.whereNot('organizations.id', platformOrganizationId)
}

/**
 * Comptes des organisations clientes, tous rôles : conseillers, admins et candidats
 * des cabinets, activés ou non, désactivés compris (la liste les affiche).
 */
export function clientAccountsScope(platformOrganizationId: number) {
  return (query: any) => query.whereNot('users.organization_id', platformOrganizationId)
}
