/**
 * Violations connues, page par page. Vide depuis #243 : toute violation fait échouer
 * `accessibilite.spec.ts`. Aucune règle n'est désactivée globalement : ajouter une page ou une
 * règle ici demande un motif, et une entrée devenue inutile fait échouer le spec.
 */
interface KnownViolation {
  rule: string
  reason: string
}

export const KNOWN_VIOLATIONS: Record<string, KnownViolation[]> = {}
