import type User from '#models/user'

/** Exports PDF d'une organisation ou d'un compte. */
export type PdfExportScope = { organizationId: number } | { userId: number }

export type SynthesisScope = {
  organizationId: number
  employeeId: number
  /** Membre d'équipe qui consulte : applique le cloisonnement de l'organisation plateforme. */
  viewer?: Pick<User, 'id' | 'role' | 'organizationId'>
}
