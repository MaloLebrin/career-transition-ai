/** Ligne de parcours telle que saisie ou extraite d'un CV, avant contrôle (#226). */
type CareerDraft = {
  startDate?: string | null
  endDate?: string | null
  isCurrent?: boolean
  description?: string | null
}

export type ExperienceDraft = CareerDraft & { title?: string | null; company?: string | null }

export type EducationDraft = CareerDraft & { degree?: string | null; school?: string | null }

/** Champ d'une ligne à compléter ou à corriger, avec le message affiché dessous. */
export type CareerFieldIssue = { field: string; message: string }
