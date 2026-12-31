import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Dernière activité du compte (#195), point de départ de l'effacement des
 * particuliers inactifs.
 *
 * `last_activity_at` vaut `now()` par défaut : les comptes existants prennent
 * la date de la migration (leur vraie dernière connexion est inconnue), donc
 * aucun ne peut être effacé avant la durée de conservation complète à partir
 * de la mise en ligne.
 *
 * `inactivity_warned_at` : e-mail d'avertissement réellement envoyé ;
 * `inactivity_warning_attempted_at` : dernier essai d'envoi, abouti ou non.
 */
export default class extends BaseSchema {
  protected tableName = 'users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('last_activity_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.timestamp('inactivity_warned_at', { useTz: true }).nullable()
      table.timestamp('inactivity_warning_attempted_at', { useTz: true }).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('inactivity_warning_attempted_at')
      table.dropColumn('inactivity_warned_at')
      table.dropColumn('last_activity_at')
    })
  }
}
