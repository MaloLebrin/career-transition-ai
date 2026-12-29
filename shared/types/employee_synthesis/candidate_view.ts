/** Identité affichée en tête de la synthèse candidat : rien d'autre de la fiche n'est envoyé. */
export interface CandidateSynthesisEmployee {
  name: string
  currentRole: string
}

/** Textes rédigés par l'expert et destinés au candidat ; `null` si vides ou pas encore visibles. */
export interface SynthesisExpertTexts {
  expertCommentsShared: string | null
  executiveSummaryOverride: string | null
}
