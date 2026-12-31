/** Lignes supprimées ou anonymisées par `candidate:purge` (docs/RGPD.md). */
export interface CandidatePurgeSummary {
  employeeId: number
  exerciseResults: number
  experiences: number
  educations: number
  notes: number
  supportPlanSteps: number
  pdfExports: number
  notifications: number
  /** Documents déposés (table `media`, issue #50). */
  documents: number
  /** Demandes d'accompagnement par un expert (#103), supprimées en cascade. */
  expertRequests: number
  /**
   * Paiements du forfait (#94) **conservés** comme pièces comptables (10 ans,
   * art. L123-22 Code de commerce) : leurs FK `employee_id` / `user_id`
   * passent à `NULL` (`ON DELETE SET NULL`), aucun champ identifiant n'y est
   * stocké — c'est l'anonymisation.
   */
  paymentsAnonymized: number
  /** Fichiers supprimés du stockage : PDF (`pdf_exports.file_path`) et documents. */
  filesDeleted: number
  /** Compte utilisateur supprimé (seulement s'il a le rôle candidat). */
  userDeleted: boolean
}
