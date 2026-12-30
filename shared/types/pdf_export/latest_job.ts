import type { PdfExportStatus } from '#shared/constants/pdf_export'

/**
 * Export PDF d'un candidat tel qu'exposé aux pages synthèse (`latestPdfJob`).
 *
 * `id` et `status` : la dernière demande. `downloadUrl` : le dernier fichier
 * téléchargeable, éventuellement celui d'une demande plus ancienne — il reste
 * proposé pendant une régénération ou après un échec (#222).
 */
export interface LatestPdfJob {
  id: number
  status: PdfExportStatus
  downloadUrl: string | null
  /** La synthèse a changé depuis ce fichier (ou son contenu est inconnu) : proposer de régénérer. */
  outdated: boolean
}
