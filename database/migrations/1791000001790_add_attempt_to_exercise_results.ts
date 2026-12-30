import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Nouvelle tentative d'un exercice déjà terminé (#217), enregistrée à part du
 * résultat : la ligne reste `completed`, ses réponses et son analyse sont
 * intactes tant que la tentative n'est pas validée.
 *
 * Aucune donnée existante à reprendre : `null` = pas de tentative en cours.
 */
export default class extends BaseSchema {
  protected tableName = 'exercise_results'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.jsonb('attempt_data').nullable()
      table.timestamp('attempt_updated_at', { useTz: true }).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('attempt_data')
      table.dropColumn('attempt_updated_at')
    })
  }
}
