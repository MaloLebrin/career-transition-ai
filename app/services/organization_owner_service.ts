import User from '#models/user'
import { USERS_ROLES } from '#shared/types/advisor/roles'

/**
 * Propriétaire d'une organisation (#229), seule définition : son premier administrateur
 * actif (ni désactivé ni supprimé ; un admin invité qui n'a pas encore choisi son mot de
 * passe compte). Jamais un candidat, un conseiller ni un expert : sans administrateur
 * actif, l'organisation n'a pas de propriétaire et n'apparaît pas dans le résultat.
 *
 * Une seule requête, quel que soit le nombre d'organisations.
 */
export async function organizationOwnerIds(
  organizationIds: number[]
): Promise<Map<number, number>> {
  if (organizationIds.length === 0) return new Map()
  const owners = await User.query()
    .whereIn('organizationId', organizationIds)
    .where('role', USERS_ROLES.ADMIN)
    .whereNull('disabledAt')
    .whereNull('deletedAt')
    .groupBy('organizationId')
    .select('organizationId')
    .min('id as owner_id')
  return new Map(owners.map((row) => [row.organizationId, Number(row.$extras.owner_id)]))
}
