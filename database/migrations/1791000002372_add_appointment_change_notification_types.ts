import { notificationTypeValues, NOTIFICATION_TYPES } from '../../shared/constants/notifications.js'
import { notificationTypeCheckStatements } from './1791000000000_resync_notifications_type_check.js'
import { BaseSchema } from '@adonisjs/lucid/schema'

const ADDED_TYPES: string[] = [
  NOTIFICATION_TYPES.APPOINTMENT_RESCHEDULED,
  NOTIFICATION_TYPES.APPOINTMENT_CANCELLED,
  NOTIFICATION_TYPES.APPOINTMENT_REMINDER,
]

/**
 * #237 : rendez-vous déplacé, annulé, et rappel de la veille. Ajoute ces types à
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
