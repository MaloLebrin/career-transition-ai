/** Demande d'accompagnement annoncée à l'équipe par e-mail (`TeamAlertMailService`). */
export interface ExpertRequestAlertInput {
  expertRequestId: number
  employeeId: number
  availability: string | null
}
