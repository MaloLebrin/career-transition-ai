import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Notes de suivi (#175) : la suppression devient réelle. Une note « supprimée
 * en douceur » restait en base sans limite de durée, hors de l'export RGPD
 * (art. 15) — les lignes déjà masquées sont effacées et la colonne retirée.
 */
export default class extends BaseSchema {
  protected tableName = 'notes'

  async up() {
    this.defer(async (db) => {
      await db.from(this.tableName).whereNotNull('deleted_at').delete()
    })
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('deleted_at')
    })
  }

  async down() {
    // Les notes effacées ne sont pas restaurables : seule la colonne revient.
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('deleted_at', { useTz: true }).nullable()
    })
  }
}
