/**
 * Séparateur « poste actuel › poste visé ». Les polices standard du PDF
 * (Helvetica, encodage WinAnsi) n'ont pas de glyphe « → » : il sortait en « ' ».
 */
export const ROLE_SEPARATOR = ' › '

/** Ligne de poste de la synthèse, commune au PDF et à l'écran. */
export function synthesisRoleText(employee: {
  currentRole: string
  targetRole?: string | null
}): string {
  const target = employee.targetRole?.trim()
  return target ? `${employee.currentRole}${ROLE_SEPARATOR}${target}` : employee.currentRole
}
