import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'

/**
 * Fiches invitées et jamais activées restées `active` par défaut (#220) :
 * `onboarding`, comme à la création. Fiches activées, archivées, en pause ou
 * terminées : inchangées. Les licences comptent toute fiche non archivée, leur
 * nombre ne change donc pas. `updated_at` n'est pas touché.
 */
export async function moveInvitedEmployeesToOnboarding(client: QueryClientContract): Promise<void> {
  await client.rawQuery(`
    UPDATE employees SET status = 'onboarding'
    WHERE status = 'active' AND NOT onboarded
  `)
}

export default class extends BaseSchema {
  protected tableName = 'employees'

  async up() {
    // `onboarded` vaut `false` par défaut : le statut par défaut dit la même chose.
    this.schema.raw(`ALTER TABLE ${this.tableName} ALTER COLUMN status SET DEFAULT 'onboarding'`)
    this.defer((client) => moveInvitedEmployeesToOnboarding(client))
  }

  /**
   * Le défaut revient ; les fiches reprises restent `onboarding`, rien ne les
   * distingue de celles créées avec ce statut (et l'activation les en sort).
   */
  async down() {
    this.schema.raw(`ALTER TABLE ${this.tableName} ALTER COLUMN status SET DEFAULT 'active'`)
  }
}
