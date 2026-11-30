import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Index des clés étrangères les plus lues (#176). PostgreSQL n'indexe pas les
 * clés étrangères : sans eux, chaque lecture d'une fiche (expériences,
 * formations, plan, notes, résultats, exports) et chaque périmètre d'équipe
 * (`teamEmployeeScope`, accueil et barre latérale du conseiller) parcourt la
 * table entière.
 *
 * - `employees (organization_id, account_type, created_at)` couvre aussi les
 *   lectures par seule organisation (préfixe) et sert la liste B2C du
 *   back-office (`SuperAdminB2cService`, tri par date d'inscription) ;
 * - `support_plan_steps (employee_id, scheduled_at)` sert aussi les prochains
 *   rendez-vous de l'accueil conseiller ;
 * - `exercise_results (employee_id, type)` : le seul index existant est partiel
 *   (`WHERE status = 'draft'`) et ne sert pas les lectures de résultats ;
 * - `pdf_exports (created_at)` sert la purge nocturne (`PurgeExpiredPdfExportsJob`).
 *
 * Création non concurrente : les tables restent petites à ce stade, le verrou
 * d'écriture dure le temps du build de chaque index.
 */
export const FOREIGN_KEY_INDEXES: Array<{ table: string; columns: string[]; name: string }> = [
  {
    table: 'employees',
    columns: ['organization_id', 'account_type', 'created_at'],
    name: 'employees_organization_account_type_created_at_index',
  },
  { table: 'employees', columns: ['advisor_id'], name: 'employees_advisor_id_index' },
  { table: 'experiences', columns: ['employee_id'], name: 'experiences_employee_id_index' },
  { table: 'educations', columns: ['employee_id'], name: 'educations_employee_id_index' },
  {
    table: 'support_plan_steps',
    columns: ['employee_id', 'scheduled_at'],
    name: 'support_plan_steps_employee_id_scheduled_at_index',
  },
  { table: 'notes', columns: ['employee_id'], name: 'notes_employee_id_index' },
  { table: 'notes', columns: ['organization_id'], name: 'notes_organization_id_index' },
  {
    table: 'exercise_results',
    columns: ['employee_id', 'type'],
    name: 'exercise_results_employee_id_type_index',
  },
  { table: 'pdf_exports', columns: ['employee_id'], name: 'pdf_exports_employee_id_index' },
  {
    table: 'pdf_exports',
    columns: ['organization_id'],
    name: 'pdf_exports_organization_id_index',
  },
  { table: 'pdf_exports', columns: ['created_at'], name: 'pdf_exports_created_at_index' },
]

export default class extends BaseSchema {
  async up() {
    for (const { table, columns, name } of FOREIGN_KEY_INDEXES) {
      this.schema.alterTable(table, (builder) => {
        builder.index(columns, name)
      })
    }
  }

  async down() {
    for (const { table, columns, name } of FOREIGN_KEY_INDEXES) {
      this.schema.alterTable(table, (builder) => {
        builder.dropIndex(columns, name)
      })
    }
  }
}
