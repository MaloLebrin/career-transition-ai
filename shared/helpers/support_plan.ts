/**
 * Lectures pures sur le plan d'accompagnement (fiche conseiller, #179).
 *
 * Les types d'exercice arrivent sous plusieurs formes (`life_curve`,
 * `LIFE_CURVE`, `life-curve`) : on les compare après normalisation.
 */

interface PlanStepExercises {
  associatedExercises?: readonly string[] | null
}

interface TypedResult {
  type: string
  date?: string | null
}

/**
 * Numéro du prochain RDV : le serveur le crée à la suite du plus grand
 * `sortOrder` (`SupportPlanStepsService`), pas selon le nombre d'étapes (#219).
 */
export function nextStepNumber(plan: ReadonlyArray<{ sortOrder?: number | null }>): number {
  return Math.max(-1, ...plan.map((step) => step.sortOrder ?? 0)) + 2
}

/** `life-curve` → `LIFE_CURVE` ; type absent → chaîne vide. */
export function normalizeExerciseType(type: string | null | undefined): string {
  return (type ?? '').toUpperCase().replace(/-/g, '_')
}

/** Résultats du candidat qui correspondent aux exercices associés à l'étape. */
export function resultsForStep<R extends TypedResult>(step: PlanStepExercises, results: R[]): R[] {
  const stepTypes = (step.associatedExercises ?? []).map(normalizeExerciseType)
  if (stepTypes.length === 0) return []
  return results.filter((result) => stepTypes.includes(normalizeExerciseType(result.type)))
}

/**
 * Le résultat le plus récent de chaque type (casse ignorée), dans l'ordre de
 * première apparition du type. Un résultat daté l'emporte sur un non daté ;
 * à date égale, le premier rencontré reste.
 */
export function latestResultPerType<R extends TypedResult>(results: R[]): R[] {
  const byType = results.reduce((latest, result) => {
    const key = result.type.toLowerCase()
    const existing = latest.get(key)
    const isNewer = !!result.date && (!existing?.date || result.date > existing.date)
    if (!existing || isNewer) latest.set(key, result)
    return latest
  }, new Map<string, R>())
  return [...byType.values()]
}
