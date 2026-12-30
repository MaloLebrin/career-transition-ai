import type { ExerciseDraftOrigin } from '#shared/constants/exercises'

/**
 * Contrat commun des outils d'exercice (`inertia/components/exercises/*Tool.tsx`, #170).
 *
 * `TResult` : données envoyées à la complétion (`onSave`).
 * `TDraft`  : état enregistré automatiquement en brouillon (`onSaveDraft`, différé par
 * `useExerciseDraft`), relu au montage via `initialDraftPromise`.
 */

/** Brouillon relu au montage : seul `data` est exploité, et il peut être incomplet. */
export type ExerciseDraftSnapshot<TDraft> = {
  /** Brouillon, nouvelle tentative ou résultat terminé (#217). */
  origin?: ExerciseDraftOrigin
  data?: Partial<TDraft> | null
}

export type InitialDraftPromise<TDraft> = Promise<ExerciseDraftSnapshot<TDraft> | null>

/** `false` (ou une promesse rejetée) : rien n'a été enregistré côté serveur. */
export type ExerciseSaveOutcome = void | boolean | Promise<void | boolean>

export interface ExerciseToolProps<TResult, TDraft = TResult> {
  onSave: (data: TResult, duration: number) => ExerciseSaveOutcome
  onSaveDraft: (data: TDraft) => ExerciseSaveOutcome
  initialDraftPromise?: InitialDraftPromise<TDraft>
  /**
   * Demande de repartir de zéro, confirmée par `ExerciseSession` (#217). Absente quand
   * l'écran propose déjà « Recommencer » au-dessus de l'outil.
   */
  onRestart?: () => void
}

/* ----------------------------------------------------------------- Valeurs */

export type ValuesPerson = { name: string; values: string }

export type ValuesResult = { selectedValues: string[]; peopleExercise: ValuesPerson[] }

export type ValuesDraft = ValuesResult & { step: 1 | 2 }

/* -------------------------------------------------- Cartographie de compétences */

export type SkillMappingRow = { id: string; mission: string; activity: string; proof: string }

export type SkillMappingResult = {
  mapping: SkillMappingRow[]
  experienceId: string
  jobTitle: string
}

export type SkillMappingDraft = {
  rows: SkillMappingRow[]
  selectedExpId: string
  step: 1 | 2
  narrative: string
}

/* -------------------------------------------------------- Cercle de contrôle */

export type CircleOfControlDecision = 'inside' | 'outside'

export type CircleOfControlGameState = 'intro' | 'playing' | 'summary'

export type CircleOfControlResult = { inControl: string[]; outControl: string[] }

export type CircleOfControlDraft = {
  decisions: Record<string, CircleOfControlDecision>
  currentIndex: number
  gameState: CircleOfControlGameState
}

/* ------------------------------------------------------------ Courbe de vie */

export type LifeCurvePoint = { year: number; satisfaction: number; label: string }

export type LifeCurveReflection = {
  form: string
  mostlySatisfied: string
  amplitude: string
  explanation: string
  surprise: string
  coherence: string
}

export type LifeCurveResult = { points: LifeCurvePoint[]; reflection: LifeCurveReflection }

export type LifeCurveDraft = LifeCurveResult & { step: 1 | 2 }

/* -------------------------------------------------------------- Motivations */

export type MotivationResult = {
  ranked: string[]
  scores: Record<string, number>
  matrix: (number | null)[][]
}

export type MotivationDraft = {
  matrix: (number | null)[][]
  currentI: number
  currentJ: number
}

/* ----------------------------------------------------------------- Ciblage */

export const TARGET_TYPES = {
  COMPANY: 'Entreprise',
  TRAINING: 'Organisme de formation',
  SECTOR: 'Secteur',
} as const

export type TargetType = (typeof TARGET_TYPES)[keyof typeof TARGET_TYPES]

/** Action à mener pour une cible (#236) ; échéance `AAAA-MM-JJ`, facultative. */
export type TargetAction = { id: string; label: string; dueDate: string | null; done: boolean }

/** Le plan d'action s'écrit depuis la page de résultat, jamais depuis l'outil de saisie. */
export type TargetItem = { id: string; name: string; type: TargetType; comment: string }

export type TargetingResult = { targets: TargetItem[] }

/* ------------------------------------------------------------- Personnalité */

/** Scores Big Five, de 1 à 10. */
export type PersonalityScores = {
  openness: number
  conscientiousness: number
  extraversion: number
  agreeableness: number
  neuroticism: number
}

/* --------------------------------------------------------------------- DISC */

/**
 * Brouillon DISC. Les types de sélection et de calcul vivent avec le questionnaire
 * (`inertia/components/exercises/disc/disc_scoring.ts`) : ils sont passés en paramètres.
 */
export type DiscDraft<TSelection, TComputation> = {
  selections: Record<number, TSelection>
  currentIdx: number
  resultPreview: TComputation | null
}
