import { notificationTypeValues, NOTIFICATION_TYPES } from '../../shared/constants/notifications.js'
import { notificationTypeCheckStatements } from './1791000000000_resync_notifications_type_check.js'
import { BaseSchema } from '@adonisjs/lucid/schema'

const ADDED_TYPES: string[] = [
  NOTIFICATION_TYPES.EXPERT_UNASSIGNED,
  NOTIFICATION_TYPES.CANDIDATE_UNASSIGNED,
]

/**
 * #236 : expert d'un particulier retiré ou remplacé. Ajoute `expert_unassigned`
 * (particulier) et `candidate_unassigned` (ancien expert) à
 * `notifications_type_check`. Le retour arrière supprime les lignes de ces types,
 * que la contrainte précédente refuserait.
 */
export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      for (const sql of notificationTypeCheckStatements(notificationTypeValues)) {
        await db.rawQuery(sql)
      }
    })
  }

  async down() {
    const previous = notificationTypeValues.filter((type) => !ADDED_TYPES.includes(type))
    this.defer(async (db) => {
      await db.from('notifications').whereIn('type', ADDED_TYPES).delete()
      for (const sql of notificationTypeCheckStatements(previous)) {
        await db.rawQuery(sql)
      }
    })
  }
}
