/**
 * Longueur maximale d'un texte de la synthèse saisi par le conseiller (#181) :
 * borne de `updateSynthesisValidator` et `maxLength` des champs de la page.
 */
export const SYNTHESIS_TEXT_MAX_LENGTH = 20_000

/** Champs texte de la synthèse modifiables par le conseiller. */
export const SYNTHESIS_TEXT_FIELDS = [
  'expertCommentsShared',
  'executiveSummaryOverride',
  'expertNotesInternal',
] as const

export type SynthesisTextField = (typeof SYNTHESIS_TEXT_FIELDS)[number]
