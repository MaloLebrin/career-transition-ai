/**
 * Traduction des violations d'unicité PostgreSQL (`23505`) en issue métier (#173).
 *
 * Un contrôle « lire puis écrire » laisse passer deux requêtes simultanées :
 * l'index unique protège la donnée, mais la seconde écriture lève `23505`, qui
 * remonte en 500. `onUniqueViolation` exécute l'écriture dans sa propre
 * transaction (un savepoint quand un appelant en a déjà ouvert une : sans
 * lui, la transaction englobante resterait `aborted` et le repli échouerait,
 * cf. docs/TESTING.md) et confie la violation attendue à un repli — erreur de
 * domaine ou relecture de la ligne gagnante.
 */
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/** Code SQLSTATE PostgreSQL `unique_violation`. */
export const PG_UNIQUE_VIOLATION = '23505'

/** Erreur PostgreSQL de violation d'unicité ; avec `constraint`, levée par cet index ou contrainte précis. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (typeof error !== 'object' || error === null) return false
  const { code, constraint: raised } = error as { code?: unknown; constraint?: unknown }
  if (code !== PG_UNIQUE_VIOLATION) return false
  return constraint === undefined || raised === constraint
}

/**
 * Exécute `write` dans une transaction (savepoint sous `trx`) ; si l'index
 * `constraint` refuse la ligne, rend le résultat de `onViolation` (qui peut
 * lever une erreur de domaine). Toute autre erreur remonte telle quelle.
 */
export async function onUniqueViolation<T>(
  constraint: string,
  write: (trx: TransactionClientContract) => Promise<T>,
  onViolation: () => Promise<T> | T,
  trx?: TransactionClientContract
): Promise<T> {
  try {
    return trx ? await trx.transaction(write) : await db.transaction(write)
  } catch (error) {
    if (isUniqueViolation(error, constraint)) return onViolation()
    throw error
  }
}
