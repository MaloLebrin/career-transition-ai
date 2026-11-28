import Organization from '#models/organization'
import { forNoKeyUpdate } from '#utils/row_lock'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Verrou des licences d'un cabinet (#173) : `SELECT … FOR NO KEY UPDATE` sur la
 * ligne `organizations`, tenu jusqu'à la fin de `trx` (`FOR NO KEY UPDATE` plutôt
 * que `FOR UPDATE` : les insertions qui référencent le cabinet ne sont pas bloquées,
 * cf. `#utils/row_lock`).
 *
 * Les plafonds (`MAX_LICENSES_ADVISORS`, `MAX_LICENSES_CANDIDATES`) et la règle
 * du dernier admin se vérifient en comptant des lignes : sans verrou, deux
 * requêtes simultanées comptent la même valeur et passent toutes deux. Toute
 * écriture qui occupe une licence ou retire un admin prend d'abord ce verrou,
 * puis compte et écrit dans la même transaction : la seconde requête attend
 * la première et compte sa ligne.
 *
 * Rend l'organisation (ou `null` si elle n'existe pas).
 */
export async function lockOrganization(
  trx: TransactionClientContract,
  organizationId: number
): Promise<Organization | null> {
  return forNoKeyUpdate(Organization.query({ client: trx }).where('id', organizationId)).first()
}
