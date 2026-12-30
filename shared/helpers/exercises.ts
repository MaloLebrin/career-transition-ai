import { EXERCISE_LIST } from '#shared/constants/exercises'

/**
 * Returns a human-friendly title for an exercise slug/type.
 * Falls back to the provided value when unknown.
 */
export function getExerciseTitle(type: string): string {
  const normalized = type.toLowerCase()
  const exercise = EXERCISE_LIST.find((e) => e.slug === normalized)
  return exercise?.title ?? type
}

/** Page de résultat d'un exercice terminé, côté candidat (#236). */
export function candidateExerciseResultPath(type: string): string {
  return `/dashboard/candidat/exercises/${type.toLowerCase()}/result`
}

/** Analyse IA du dernier résultat analysé d'un exercice, ou `null` (#221). */
export function latestExerciseAnalysis(
  results: Array<{ type: string; date?: string | null; qualitativeAnalysis?: string | null }>,
  type: string
): string | null {
  const [latest] = results
    .filter((result) => result.type.toLowerCase() === type.toLowerCase())
    .filter((result) => Boolean(result.qualitativeAnalysis))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return latest?.qualitativeAnalysis ?? null
}
