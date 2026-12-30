import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Empreinte (SHA-256) du contenu de la synthèse repris dans un PDF (#222) :
 * comparée à celle de la synthèse actuelle, elle dit si l'export est à
 * régénérer. Posée par `GenerateEmployeeSynthesisPdf` en fin de génération.
 *
 * `null` pour les exports déjà générés : contenu inconnu, la régénération est
 * proposée.
 */
export default class extends BaseSchema {
  protected tableName = 'pdf_exports'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('content_fingerprint', 64).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('content_fingerprint')
    })
  }
}
