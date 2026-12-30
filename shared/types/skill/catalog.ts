/** Compétence demandée par son nom : reprise du catalogue, ou créée pour l'organisation. */
export type SkillRequest = {
  name: string
  /** Utilisée seulement si la compétence est créée. */
  category?: string | null
}
