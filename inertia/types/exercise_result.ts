import type {
  ExerciceResultStatus,
  ExerciceResultType,
  ExerciseDraftOrigin,
  QualitativeAnalysisStatus,
} from '../../shared/constants/exercises'

export interface ExerciseResult {
  id: number
  type: ExerciceResultType
  date: string
  duration: number
  data: any
  progressPercent?: number
  /** #219 : `draft` = exercice en cours, à ne pas présenter comme un résultat. */
  status?: ExerciceResultStatus
  quantitativeScore: number
  qualitativeAnalysis?: string
  /** #171 : statut de l'analyse IA (`pending`, `done`, `failed`), `null` si non demandée. */
  qualitativeAnalysisStatus?: QualitativeAnalysisStatus | null
  /** #101 : résultat réservé au forfait (B2C non payé) — `data` vidé, score à 0, analyse retirée. */
  locked?: true
  /** #101 : résultat visible mais analyse IA réservée au forfait. */
  analysisLocked?: true
}

export interface ExerciseDraft {
  /** API validator expects a string; server-loaded drafts may still use a numeric id in JSON. */
  employeeId: string | number
  type: ExerciceResultType
  lastUpdated: string
  /** Posé par le serveur (#217) : brouillon, nouvelle tentative ou résultat terminé. */
  origin?: ExerciseDraftOrigin
  data: any
}
