import type { QualitativeAnalysisStatus } from '#shared/constants/exercises'

/**
 * État de l'analyse IA d'un exercice montré à l'écran (#225), `null` quand il n'y
 * a rien à dire (aucune analyse demandée, analyse terminée ou non autorisée).
 */
export interface ExerciseAnalysisView {
  status: QualitativeAnalysisStatus
  /** Bouton « Lancer » / « Relancer » : droit, fournisseur et nombre de relances vérifiés. */
  canLaunch: boolean
}
