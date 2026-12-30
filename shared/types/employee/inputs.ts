export type CreateEmployeeInput = {
  organizationId: number
  advisorId?: number | null
  name: string
  email: string
  currentRole?: string
  targetRole?: string
  summary?: string
}

/** Sans statut ni onboarding : ils ont leurs propres actions, qui contrôlent la licence (#214). */
export type UpdateEmployeeInput = {
  advisorNotes?: string
  /** `null` efface le champ, `undefined` le conserve. */
  targetRole?: string | null
  summary?: string | null
  name?: string
  currentRole?: string | null
}
