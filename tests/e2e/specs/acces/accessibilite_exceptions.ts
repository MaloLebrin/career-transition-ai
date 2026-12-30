/**
 * Violations connues, page par page, à corriger dans l'audit d'accessibilité (#243). Aucune règle
 * n'est désactivée globalement : ajouter une page ou une règle ici demande un motif, et une
 * entrée devenue inutile fait échouer `accessibilite.spec.ts`.
 */
interface KnownViolation {
  rule: string
  reason: string
}

/** Textes atténués des anciennes teintes (`brand-navy/30` à `/50`, `slate-400`) : à migrer vers les rôles de DESIGN.md. */
const FADED_TEXT: KnownViolation = {
  rule: 'color-contrast',
  reason: 'textes secondaires et en-têtes de tableau aux anciennes teintes, sous 4,5:1',
}

export const KNOWN_VIOLATIONS: Record<string, KnownViolation[]> = {
  'candidat-synthese': [FADED_TEXT],
  'candidat-profil': [FADED_TEXT],
  'candidat-exercice': [FADED_TEXT],
  'conseiller-accueil': [FADED_TEXT],
  'conseiller-candidats': [
    FADED_TEXT,
    {
      rule: 'scrollable-region-focusable',
      reason: 'lignes ouvertes au clic seulement, sans lien : tableau inaccessible au clavier',
    },
  ],
  'conseiller-fiche': [FADED_TEXT],
  'conseiller-synthese': [FADED_TEXT],
  'conseiller-reglages': [FADED_TEXT],
  'conseiller-pdf': [FADED_TEXT],
  'super-admin-organisations': [FADED_TEXT],
  'super-admin-utilisateurs': [FADED_TEXT],
  'super-admin-usage': [FADED_TEXT],
}
