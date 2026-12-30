import Employee from '#models/employee'
import { PDF_EXPORT_STATUSES, type PdfExportStatus } from '#shared/constants/pdf_export'
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { DateTime } from 'luxon'

export default class PdfExport extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare userId: number

  @column()
  declare organizationId: number | null

  @column()
  declare employeeId: number

  @column()
  declare advisorUserId: number | null

  @column()
  declare status: PdfExportStatus

  @column()
  declare errorMessage: string | null

  @column()
  declare filePath: string | null

  @column()
  declare fileName: string | null

  @column()
  declare mimeType: string | null

  @column()
  declare size: number | null

  /** Le PDF contient les textes de l'expert ; `true` par défaut en base (contenu inconnu). */
  @column()
  declare containsExpertTexts: boolean

  /** Empreinte du contenu repris dans le PDF (#222) ; `null` : export antérieur, contenu inconnu. */
  @column()
  declare contentFingerprint: string | null

  @column.dateTime()
  declare startedAt: DateTime | null

  @column.dateTime()
  declare finishedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Employee)
  declare employee: BelongsTo<typeof Employee>

  static statuses = PDF_EXPORT_STATUSES
}
