/**
 * Verrou de ligne `FOR NO KEY UPDATE` sur une requête Lucid (#173).
 *
 * Lucid n'expose que `forUpdate()`, qui bloque aussi le `FOR KEY SHARE` que
 * PostgreSQL pose sur une ligne parente à chaque insertion d'une ligne qui la
 * référence (clé étrangère) : verrouiller une organisation en `FOR UPDATE`
 * ferait attendre toute insertion d'utilisateur, de fiche, de compétence… de
 * ce cabinet. `FOR NO KEY UPDATE` sérialise les écrivains entre eux (il entre
 * en conflit avec lui-même) sans bloquer ces insertions.
 */
export function forNoKeyUpdate<Q extends { knexQuery: { forNoKeyUpdate(): unknown } }>(
  query: Q
): Q {
  query.knexQuery.forNoKeyUpdate()
  return query
}
