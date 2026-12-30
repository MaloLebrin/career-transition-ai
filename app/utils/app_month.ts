import { APP_TIME_ZONE } from '#shared/helpers/date'
import { DateTime } from 'luxon'

/**
 * Début du mois civil à l'heure de Paris, quel que soit le fuseau du serveur
 * (#220) : le 1er décembre à 00 h 30 à Paris, il est encore novembre en UTC.
 */
export function startOfAppMonth(now: DateTime = DateTime.now()): Date {
  return now.setZone(APP_TIME_ZONE).startOf('month').toJSDate()
}
