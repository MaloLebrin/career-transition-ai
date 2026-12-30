import type { ExerciceResultType } from '#shared/constants/exercises'

/** Résultat d'exercice affiché dans la synthèse : réduit à ce que le PDF montre (#236). */
export interface CandidateSynthesisResult {
  id: number
  type: ExerciceResultType
  date: string
  duration: number
  data: Record<string, unknown>
  qualitativeAnalysis: string | null
}

export interface CandidateSynthesisExperience {
  id: number
  title: string
  company: string
  type: string | null
  startDate: string
  endDate: string | null
  isCurrent: boolean
  description: string | null
}

export interface CandidateSynthesisEducation {
  id: number
  degree: string
  school: string
  startDate: string
  endDate: string | null
  isCurrent: boolean
  description: string | null
}

/**
 * Profil de la synthèse à l'écran : même contenu que le PDF partagé, pas
 * davantage (#236). Tout champ ajouté au PDF s'ajoute ici.
 */
export interface CandidateSynthesisEmployee {
  name: string
  email: string
  /** « Poste actuel › poste visé ». */
  roleText: string
  summary: string | null
  experiences: CandidateSynthesisExperience[]
  educations: CandidateSynthesisEducation[]
  skills: Array<{ name: string; level: number }>
  results: CandidateSynthesisResult[]
}

/** Textes rédigés par l'expert et destinés au candidat ; `null` si vides ou pas encore visibles. */
export interface SynthesisExpertTexts {
  expertCommentsShared: string | null
  executiveSummaryOverride: string | null
}
