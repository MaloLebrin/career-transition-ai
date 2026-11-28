import type {
  CloudinaryDeliveryType,
  CloudinaryResourceType,
} from '#shared/types/storage/cloudinary'
import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { DateTime } from 'luxon'

/**
 * Fichier Cloudinary à supprimer (outbox, #175) : inscrit avant la
 * suppression, retiré une fois le fichier détruit
 * (`#services/file_deletion_outbox_service`).
 */
export default class PendingFileDeletion extends BaseModel {
  static table = 'pending_file_deletions'

  @column({ isPrimary: true })
  declare id: number

  /** `public_id` Cloudinary, dérivé d'ids : aucune donnée personnelle. */
  @column()
  declare publicId: string

  @column()
  declare resourceType: CloudinaryResourceType

  @column()
  declare deliveryType: CloudinaryDeliveryType

  /** Tentatives de suppression échouées. */
  @column()
  declare attempts: number

  @column.dateTime()
  declare lastAttemptAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
