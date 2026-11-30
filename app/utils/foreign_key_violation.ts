/**
 * Violations de clé étrangère PostgreSQL (`23503`, #181).
 *
 * Un contrôle « compter puis supprimer » ne voit pas une ligne fille insérée
 * entre les deux : la clé étrangère en `RESTRICT` protège la donnée, mais la
 * suppression lève `23503`, qui remonterait en 500. L'appelant la traduit en
 * erreur de domaine (ex. `OrganizationNotEmptyError`).
 */

/** Code SQLSTATE PostgreSQL `foreign_key_violation`. */
export const PG_FOREIGN_KEY_VIOLATION = '23503'

/** Erreur PostgreSQL de violation de clé étrangère ; avec `constraint`, levée par cette contrainte précise. */
export function isForeignKeyViolation(error: unknown, constraint?: string): boolean {
  if (typeof error !== 'object' || error === null) return false
  const { code, constraint: raised } = error as { code?: unknown; constraint?: unknown }
  if (code !== PG_FOREIGN_KEY_VIOLATION) return false
  return constraint === undefined || raised === constraint
}
