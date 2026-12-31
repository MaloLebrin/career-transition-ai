import { BaseSchema } from '@adonisjs/lucid/schema'

/** Purge nocturne des notifications anciennes (#195) : lecture par date, tous comptes confondus. */
export default class extends BaseSchema {
  protected tableName = 'notifications'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.index(['created_at'])
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropIndex(['created_at'])
    })
  }
}
