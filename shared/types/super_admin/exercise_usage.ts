/** Filtres de l'usage des exercices (`?from=&to=&organizationId=`), dates ISO `YYYY-MM-DD`. */
export interface ExerciseUsageParams {
  from: string
  to: string
  organizationId: number | null
}

/** Nombre d'exercices terminés d'un type dans une organisation. */
export interface ExerciseUsageRow {
  organizationId: number
  organizationName: string
  type: string
  total: number
}

/** Usage agrégé d'une organisation (page `dashboard/admin/exercises/Usage`). */
export interface OrganizationExerciseUsage {
  id: number
  name: string
  totalsByType: Record<string, number>
  totalExercises: number
}
