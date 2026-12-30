/**
 * Configuration partagée des types et statuts d'exercices.
 *
 * IMPORTANT:
 * - Toute nouvelle valeur ajoutée ici doit rester synchronisée
 *   avec le frontend (Inertia) via `inertia/config/exercises.ts`.
 * - Les slugs définis ici sont utilisés:
 *   - côté backend pour persister les résultats (Lucid),
 *   - côté frontend pour construire les routes Inertia
 *     (voir `EXERCISE_SLUGS`).
 */

export const EXERCICE_RESULTS_TYPES = {
  MOTIVATION: 'motivation',
  VALUES: 'values',
  PERSONALITY: 'personality',
  LIFE_CURVE: 'life_curve',
  TARGETING: 'targeting',
  DISC: 'disc',
  CIRCLE_OF_CONTROL: 'circle_of_control',
  SKILL_MAPPING: 'skill_mapping',
} as const

export const exerciceResultTypesValues = Object.values(EXERCICE_RESULTS_TYPES)

/**
 * Nombre de blocs du questionnaire DISC (`DISC_BLOCKS`, côté front). Sert au
 * calcul de progression d'un brouillon (`shared/helpers/exercise_progress.ts`),
 * qui ne peut pas importer `inertia/` ; un test vérifie que les deux concordent.
 */
export const DISC_BLOCK_COUNT = 24

export type ExerciceResultType =
  (typeof EXERCICE_RESULTS_TYPES)[keyof typeof EXERCICE_RESULTS_TYPES]

/**
 * La base peut encore contenir des types retirés (`competencies`, `cv_analysis`,
 * #228 : jamais proposés à l'écran, lignes conservées). Tout ce qui liste des
 * exercices lus en base passe par ce filtre ; seuls l'export RGPD et le dossier
 * ZIP gardent ces lignes, sous `RETIRED_EXERCISE_LABEL`.
 */
export function isExerciceResultType(type: unknown): type is ExerciceResultType {
  return (exerciceResultTypesValues as unknown[]).includes(type)
}

export const RETIRED_EXERCISE_LABEL = 'Ancien exercice'

export const exerciceResultStatusValues = {
  DRAFT: 'draft',
  COMPLETED: 'completed',
} as const

export type ExerciceResultStatus =
  (typeof exerciceResultStatusValues)[keyof typeof exerciceResultStatusValues]

export const exerciceResultStatusValuesValues = Object.values(exerciceResultStatusValues)

/**
 * Provenance des réponses avec lesquelles un exercice s'ouvre (#217) :
 * brouillon d'un premier passage, nouvelle tentative commencée après un
 * résultat terminé, ou résultat terminé lui-même.
 */
export const EXERCISE_DRAFT_ORIGINS = {
  DRAFT: 'draft',
  ATTEMPT: 'attempt',
  COMPLETED: 'completed',
} as const

export type ExerciseDraftOrigin =
  (typeof EXERCISE_DRAFT_ORIGINS)[keyof typeof EXERCISE_DRAFT_ORIGINS]

/**
 * Statut de l'analyse IA qualitative d'un résultat (#171). `null` : aucune
 * analyse demandée (brouillon, exercice verrouillé). `pending` : job en file ou
 * en cours d'essais ; `done` : texte enregistré ; `failed` : tous les essais du
 * job ont échoué, le conseiller ou le candidat peut relancer ; `unavailable` :
 * analyse due, mais aucun fournisseur IA configuré (#225), lançable ensuite.
 * Synchronisé avec la contrainte CHECK `exercise_results_qualitative_analysis_status_check`.
 */
export const QUALITATIVE_ANALYSIS_STATUSES = {
  PENDING: 'pending',
  DONE: 'done',
  FAILED: 'failed',
  UNAVAILABLE: 'unavailable',
} as const

export type QualitativeAnalysisStatus =
  (typeof QUALITATIVE_ANALYSIS_STATUSES)[keyof typeof QUALITATIVE_ANALYSIS_STATUSES]

export const qualitativeAnalysisStatusValues = Object.values(QUALITATIVE_ANALYSIS_STATUSES)

/** Relances par le candidat d'une analyse en échec (#225), remises à zéro par de nouvelles réponses. */
export const CANDIDATE_ANALYSIS_MAX_RETRIES = 3

export interface ExerciseListEntry {
  slug: string
  title: string
  description: string
}

/** Liste ordonnée des exercices pour la page liste (titres et descriptions). */
export const EXERCISE_LIST: ExerciseListEntry[] = [
  {
    slug: EXERCICE_RESULTS_TYPES.MOTIVATION,
    title: 'Analyse Motivations',
    description: "Comparez vos leviers d'engagement et hiérarchisez ce qui compte pour vous.",
  },
  {
    slug: EXERCICE_RESULTS_TYPES.VALUES,
    title: 'Recherche de Valeurs',
    description:
      'Identifiez vos valeurs fondamentales et leur impact sur vos choix professionnels.',
  },
  {
    slug: EXERCICE_RESULTS_TYPES.LIFE_CURVE,
    title: 'La courbe de vie',
    description: "Tracer l'évolution de votre satisfaction au fil des années.",
  },
  {
    slug: EXERCICE_RESULTS_TYPES.PERSONALITY,
    title: 'Questionnaire Personnalité',
    description:
      'Explorer vos traits de personnalité et leur lien avec votre posture professionnelle.',
  },
  {
    slug: EXERCICE_RESULTS_TYPES.TARGETING,
    title: 'Ciblage Organismes',
    description: "Recherche d'organismes de formation ou d'emploi ciblés.",
  },
  {
    slug: EXERCICE_RESULTS_TYPES.DISC,
    title: 'Diagnostic DISC',
    description:
      'Découvrez votre profil comportemental (Dominance, Influence, Stabilité, Conformité).',
  },
  {
    slug: EXERCICE_RESULTS_TYPES.SKILL_MAPPING,
    title: 'Cartographie des Compétences',
    description: 'Mettez en lumière vos preuves et réalisations par mission et activité.',
  },
  {
    slug: EXERCICE_RESULTS_TYPES.CIRCLE_OF_CONTROL,
    title: 'Cercle de Contrôle',
    description: 'Distinguer ce qui dépend de vous de ce qui ne dépend pas de vous.',
  },
]
