import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Statut de suivi d'une fiche au moment de son archivage (#228), rendu par la
 * restauration. `null` : fiche non archivée, archivée pendant l'onboarding ou
 * avant cette migration ; elle revient alors `active` ou `onboarding`.
 *
 * Valeurs de `EMPLOYEE_TRACKING_STATUSES`, figées ici.
 */
export default class extends BaseSchema {
  protected tableName = 'employees'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('status_before_archive', 50).nullable()
    })
    this.schema.raw(`
      ALTER TABLE "employees"
      ADD CONSTRAINT "employees_status_before_archive_check"
      CHECK (status_before_archive IS NULL OR status_before_archive IN ('active', 'on-hold', 'completed'))
    `)
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('status_before_archive')
    })
  }
}
