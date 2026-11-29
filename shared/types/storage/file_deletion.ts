/** Bilan d'une série de suppressions de fichiers (`FileDeletionOutboxService`, #175). */
export interface FileDeletionResult {
  /** Fichiers effectivement retirés du stockage (déjà absents non comptés). */
  destroyed: number
  /** Échecs : les fichiers restent inscrits dans `pending_file_deletions`. */
  failed: number
}
