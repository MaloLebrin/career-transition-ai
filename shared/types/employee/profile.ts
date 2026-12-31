/** Profil enregistré par le candidat lui-même (`CandidatProfileService.updateForUser`). */
export type UpdateOwnProfileInput = {
  name?: string
  /** `null` : champ vidé, à effacer ; absent : conservé (#226). */
  currentRole?: string | null
  targetRole?: string | null
  summary?: string | null
  experiences?: Array<{
    title?: string
    company?: string
    type?: string
    startDate?: string
    endDate?: string | null
    isCurrent?: boolean
    description?: string
  }>
  educations?: Array<{
    degree?: string
    school?: string
    startDate?: string
    endDate?: string | null
    isCurrent?: boolean
    description?: string
  }>
  skills?: Array<{
    name?: string
    level?: number
  }>
}

export type UpdateOwnProfileOptions = {
  /**
   * Fin de l'onboarding : active la fiche (`EmployeesService.completeOnboarding`).
   * Fiche archivée entre-temps → `CandidateArchivedError`, rien n'est enregistré (#213).
   */
  forceOnboarded?: boolean
}
