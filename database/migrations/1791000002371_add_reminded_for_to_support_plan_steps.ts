import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * #237 : horaire pour lequel le rappel de la veille est réglé (envoyé, ou inutile
 * parce que le rendez-vous a été pris trop tard). Égal à `scheduled_at` = plus de
 * rappel à envoyer ; un nouvel horaire rouvre le droit au rappel.
 */
export default class extends BaseSchema {
  protected tableName = 'support_plan_steps'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('reminded_for', { useTz: true }).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('reminded_for')
    })
  }
}
