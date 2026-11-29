import { mediaDeliveryTypeValues, mediaResourceTypeValues } from '#shared/constants/media'
import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Fichiers Cloudinary à supprimer (#175, `#services/file_deletion_outbox_service`).
 *
 * Inscrits dans la transaction qui supprime leur ligne métier (purge RGPD,
 * purge des exports expirés) ou après un échec de suppression, puis retirés
 * par `ProcessPendingFileDeletionsJob` : un fichier ne reste jamais orphelin
 * parce que le stockage était indisponible au moment de la purge.
 * `public_id` est dérivé d'ids (jamais de nom de candidat).
 */
export default class extends BaseSchema {
  protected tableName = 'pending_file_deletions'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table.string('public_id', 255).notNullable().unique()
      table.string('resource_type', 16).notNullable()
      table.string('delivery_type', 16).notNullable()
      table.integer('attempts').notNullable().defaultTo(0)
      table.timestamp('last_attempt_at', { useTz: true }).nullable()
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
    })

    this.schema.raw(`
      ALTER TABLE "${this.tableName}"
      ADD CONSTRAINT "${this.tableName}_resource_type_check"
      CHECK (resource_type IN (${mediaResourceTypeValues.map((v) => `'${v}'`).join(',')}))
    `)
    this.schema.raw(`
      ALTER TABLE "${this.tableName}"
      ADD CONSTRAINT "${this.tableName}_delivery_type_check"
      CHECK (delivery_type IN (${mediaDeliveryTypeValues.map((v) => `'${v}'`).join(',')}))
    `)
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
