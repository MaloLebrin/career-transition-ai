/** Conseiller d'une fiche, tel que l'admin du cabinet le voit (#230). */
export interface EmployeeAdvisor {
  name: string
  /** `false` : accès retiré ou compte parti, la fiche est à réassigner. */
  active: boolean
}

/** Bloc « Conseiller » de la fiche candidat, réservé à l'admin du cabinet. */
export interface AdvisorAssignment {
  advisorId: number | null
  /** `null` : aucun conseiller. */
  advisor: EmployeeAdvisor | null
  /** Membres actifs à qui confier la fiche, admins compris. */
  members: { id: number; name: string }[]
}
