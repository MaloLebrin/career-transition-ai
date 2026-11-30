/**
 * Textes de la synthèse saisis par le conseiller (payload de
 * `updateSynthesisValidator`) ; un champ absent est enregistré à `null`.
 */
export interface UpdateSynthesisInput {
  expertNotesInternal?: string | null
  expertCommentsShared?: string | null
  executiveSummaryOverride?: string | null
}
