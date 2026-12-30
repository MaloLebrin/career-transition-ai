import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'

/** Message posé par `down()` sur une inscription à la liste d'attente, qui n'en a pas. */
export const WAITLIST_ROLLBACK_MESSAGE = 'Inscription à la liste d’attente'

/** Retour à l'ancien schéma sans perdre d'adresse : l'inscription redevient un contact. */
export async function convertWaitlistToContact(db: QueryClientContract): Promise<void> {
  await db
    .from('contact_requests')
    .where('type', 'waitlist')
    .update({ type: 'contact', name: db.raw('email'), message: WAITLIST_ROLLBACK_MESSAGE })
}

/**
 * Liste d'attente des particuliers (#227) : type `waitlist`, qui ne porte qu'une adresse.
 * `name` et `message` restent obligatoires pour les autres types. Les demandes existantes ne
 * sont pas reclassées.
 *
 * Valeurs figées, synchronisées avec `CONTACT_REQUEST_TYPES`.
 */
export default class extends BaseSchema {
  protected tableName = 'contact_requests'

  async up() {
    this.replaceTypeCheck(['contact', 'demo', 'waitlist'])
    this.schema.alterTable(this.tableName, (table) => {
      table.setNullable('name')
      table.setNullable('message')
    })
    this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD CONSTRAINT contact_requests_content_check ` +
        `CHECK (type = 'waitlist' OR (name IS NOT NULL AND message IS NOT NULL))`
    )
  }

  async down() {
    this.defer(convertWaitlistToContact)
    this.schema.raw(`ALTER TABLE ${this.tableName} DROP CONSTRAINT contact_requests_content_check`)
    this.schema.alterTable(this.tableName, (table) => {
      table.dropNullable('name')
      table.dropNullable('message')
    })
    this.replaceTypeCheck(['contact', 'demo'])
  }

  private replaceTypeCheck(values: string[]) {
    const constraint = 'contact_requests_type_check'
    const list = values.map((value) => `'${value}'`).join(', ')
    this.schema.raw(`ALTER TABLE ${this.tableName} DROP CONSTRAINT ${constraint}`)
    this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD CONSTRAINT ${constraint} CHECK (type IN (${list}))`
    )
  }
}
