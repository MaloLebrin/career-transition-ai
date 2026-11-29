export const PDF_EXPORT_STATUSES = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const

export type PdfExportStatus = (typeof PDF_EXPORT_STATUSES)[keyof typeof PDF_EXPORT_STATUSES]

export const pdfExportStatusValues = Object.values(PDF_EXPORT_STATUSES)

/**
 * Durée de conservation d'un export PDF généré : passé ce délai, le fichier
 * est supprimé du stockage (`PurgeExpiredPdfExportsJob`) ; la ligne reste,
 * sans lien de téléchargement, et le PDF peut être régénéré.
 */
export const PDF_EXPORT_RETENTION_DAYS = 30

/**
 * Motif affiché quand la génération d'un export échoue (#174) : jamais le
 * message technique de l'erreur, qui part dans le logger et le suivi des
 * erreurs (`reportError`).
 */
export const PDF_EXPORT_FAILED_MESSAGE =
  'La génération du PDF a échoué. Relancez-la ; si le problème persiste, contactez le support.'

/**
 * Âge à partir duquel un export resté `pending` ou `processing` est considéré
 * bloqué (#174) — dispatch perdu, worker redémarré pendant la génération. Le
 * balayage `RecoverStalePdfExportsJob` le remet en file (`pending`) ou le passe
 * en `failed` (`processing`).
 */
export const PDF_EXPORT_STALE_MINUTES = 15
