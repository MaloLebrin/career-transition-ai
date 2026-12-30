import Employee from '#models/employee'
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { DateTime } from 'luxon'
import {
  exerciceResultTypesValues,
  type ExerciceResultStatus,
  type QualitativeAnalysisStatus,
  type ExerciceResultType,
} from '../../shared/constants/exercises.js'

export default class ExerciseResult extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare employeeId: number

  @column()
  declare type: ExerciceResultType

  @column()
  declare status: ExerciceResultStatus

  @column.date()
  declare date: DateTime | null

  @column()
  declare duration: number | null

  @column()
  declare progressPercent: number | null

  @column({
    consume: (value: string) => (typeof value === 'string' ? JSON.parse(value) : value),
    prepare: (value: unknown) => (typeof value === 'object' ? JSON.stringify(value) : value),
  })
  declare data: Record<string, unknown>

  /**
   * Réponses de la nouvelle tentative d'un exercice déjà terminé (#217), à part
   * de `data` : le résultat et son analyse restent intacts jusqu'à sa validation
   * (`saveResult`). Jamais sérialisées avec la fiche.
   */
  @column({
    serializeAs: null,
    consume: (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value),
    prepare: (value: unknown) =>
      value !== null && typeof value === 'object' ? JSON.stringify(value) : value,
  })
  declare attemptData: Record<string, unknown> | null

  /** Dernier enregistrement de la tentative ; `updatedAt` reste celui du résultat. */
  @column.dateTime({ serializeAs: null })
  declare attemptUpdatedAt: DateTime | null

  @column()
  declare qualitativeAnalysis: string | null

  /**
   * Date de la dernière analyse IA produite pour ce résultat (#168). Survit à
   * l'effacement du texte quand les réponses changent : c'est elle, pas le
   * texte, qui compte pour la politique B2C « une analyse ».
   */
  @column.dateTime()
  declare analyzedAt: DateTime | null

  /** Statut de l'analyse IA (#171) ; `null` : aucune analyse demandée. */
  @column()
  declare qualitativeAnalysisStatus: QualitativeAnalysisStatus | null

  /** Dernière demande d'analyse (#171) : un job plus ancien ne modifie plus le statut. */
  @column()
  declare qualitativeAnalysisRequestId: string | null

  /** Relances du candidat après un échec (#225), plafonnées par `CANDIDATE_ANALYSIS_MAX_RETRIES`. */
  @column({ serializeAs: null })
  declare qualitativeAnalysisRetryCount: number

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Employee)
  declare employee: BelongsTo<typeof Employee>
}

// Ré-export pour compatibilité des imports existants (#models/exercise_result)
export { exerciceResultTypesValues }
export type { ExerciceResultType }
