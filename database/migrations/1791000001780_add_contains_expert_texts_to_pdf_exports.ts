import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Le PDF d'un export contient-il les textes de l'expert (commentaires, résumé) ?
 * Renseigné par `GenerateEmployeeSynthesisPdf` à la fin de la génération.
 *
 * Valeur par défaut `true` : le contenu des exports déjà générés n'a pas été
 * enregistré, le cas le plus restrictif est retenu.
 */
export default class extends BaseSchema {
  protected tableName = 'pdf_exports'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.boolean('contains_expert_texts').notNullable().defaultTo(true)
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('contains_expert_texts')
    })
  }
}
