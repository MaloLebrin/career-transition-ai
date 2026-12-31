import ContactRequest from '#models/contact_request'
import Notification from '#models/notification'
import {
  CONTACT_REQUEST_RETENTION_YEARS,
  NOTIFICATION_RETENTION_YEARS,
  RETENTION_SWEEP,
} from '#shared/constants/retention'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

/**
 * Purges par ancienneté (#195) : notifications et demandes de contact. Lots
 * bornés, rejouables sans effet ; un reste éventuel part au passage suivant.
 */
export class DataRetentionService {
  /** Notifications créées il y a plus de `NOTIFICATION_RETENTION_YEARS` an(s), lues ou non. */
  public async purgeNotifications(
    now: DateTime = DateTime.now(),
    batchSize: number = RETENTION_SWEEP.ROWS_PER_BATCH
  ): Promise<number> {
    const cutoff = now.minus({ years: NOTIFICATION_RETENTION_YEARS }).toSQL()!
    return this.inBatches(batchSize, () =>
      Notification.query()
        .whereIn(
          'id',
          Notification.query()
            .where('createdAt', '<', cutoff)
            .orderBy('createdAt', 'asc')
            .limit(batchSize)
            .select('id')
        )
        .delete()
    )
  }

  /**
   * Demandes dont l'adresse n'a plus écrit depuis `CONTACT_REQUEST_RETENTION_YEARS` ans.
   *
   * Le « dernier contact » est le dernier message de la personne : chaque envoi
   * crée une ligne, donc la plus récente `created_at` de l'adresse (casse
   * ignorée). `updated_at` ne compte pas : il change quand l'équipe classe la demande.
   */
  public async purgeContactRequests(
    now: DateTime = DateTime.now(),
    batchSize: number = RETENTION_SWEEP.ROWS_PER_BATCH
  ): Promise<number> {
    const cutoff = now.minus({ years: CONTACT_REQUEST_RETENTION_YEARS }).toSQL()!
    return this.inBatches(batchSize, () =>
      ContactRequest.query()
        .whereIn(
          'id',
          db
            .from('contact_requests as expired')
            .where('expired.created_at', '<', cutoff)
            .whereNotExists((recent) =>
              recent
                .from('contact_requests as recent')
                .whereRaw('LOWER(TRIM(recent.email)) = LOWER(TRIM(expired.email))')
                .where('recent.created_at', '>=', cutoff)
            )
            .orderBy('expired.created_at', 'asc')
            .limit(batchSize)
            .select('expired.id')
        )
        .delete()
    )
  }

  private async inBatches(
    batchSize: number,
    deleteBatch: () => PromiseLike<unknown[]>
  ): Promise<number> {
    let total = 0
    for (let batch = 0; batch < RETENTION_SWEEP.MAX_BATCHES; batch++) {
      const [deleted] = await deleteBatch()
      total += Number(deleted ?? 0)
      if (Number(deleted ?? 0) < batchSize) break
    }
    return total
  }
}
