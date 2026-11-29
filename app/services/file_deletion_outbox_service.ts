import PendingFileDeletion from '#models/pending_file_deletion'
import { CloudinaryService } from '#services/cloudinary_service'
import { reportError } from '#services/error_tracking_service'
import type { CloudinaryAsset } from '#shared/types/storage/cloudinary'
import type { FileDeletionResult } from '#shared/types/storage/file_deletion'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/** Fichiers retentés par exécution de `ProcessPendingFileDeletionsJob`. */
export const FILE_DELETION_BATCH_SIZE = 200

/**
 * Échecs signalés au suivi des erreurs : le premier, puis une relance au bout
 * d'un jour de tentatives horaires. Au-delà, le fichier est toujours retenté
 * mais sans nouvel événement (pas d'inondation de Sentry pour une erreur
 * permanente) ; `attempts` reste visible en base.
 */
export const FILE_DELETION_REPORTED_ATTEMPTS: readonly number[] = [1, 24]

/**
 * Délai pendant lequel un fichier **absent** du stockage reste dans l'outbox.
 * La purge RGPD inscrit aussi la clé attendue d'un export PDF en cours : si le
 * job de génération le téléverse après la purge (job en vol), le passage
 * horaire suivant le supprime. Passé ce délai, la ligne d'un fichier absent
 * est retirée.
 */
export const FILE_DELETION_ABSENT_GRACE_HOURS = 24

function assetOf(row: PendingFileDeletion): CloudinaryAsset {
  return { publicId: row.publicId, resourceType: row.resourceType, deliveryType: row.deliveryType }
}

/**
 * Outbox des suppressions de fichiers Cloudinary (#175, `docs/CLOUDINARY.md`).
 *
 * Une purge inscrit ses fichiers avec {@link enqueue} dans la transaction qui
 * supprime les lignes, puis appelle {@link destroy} une fois la transaction
 * validée. Un fichier supprimé quitte l'outbox ; un échec y reste (ou y est
 * ajouté), est signalé par `reportError`, et `ProcessPendingFileDeletionsJob`
 * le retente ({@link drain}) jusqu'à ce qu'il parte. Un échec n'interrompt
 * jamais les suppressions suivantes.
 */
@inject()
export class FileDeletionOutboxService {
  constructor(private cloudinary: CloudinaryService) {}

  /** Inscrit les fichiers (sans doublon) ; dans `trx` si fourni. */
  async enqueue(assets: CloudinaryAsset[], trx?: TransactionClientContract): Promise<void> {
    if (assets.length === 0) return
    await PendingFileDeletion.fetchOrCreateMany(
      'publicId',
      assets.map((asset) => ({ ...asset, attempts: 0 })),
      { client: trx }
    )
  }

  /**
   * Supprime chaque fichier, l'un après l'autre. Succès : retiré de l'outbox ;
   * fichier absent : retiré une fois sa ligne plus vieille que
   * {@link FILE_DELETION_ABSENT_GRACE_HOURS}. Échec : inscrit ou mis à jour,
   * signalé, puis on passe au suivant.
   */
  async destroy(assets: CloudinaryAsset[]): Promise<FileDeletionResult> {
    const result: FileDeletionResult = { destroyed: 0, failed: 0 }
    // Suppressions enchaînées : une erreur ne doit pas arrêter les suivantes.
    for (const asset of assets) {
      let existed: boolean
      try {
        existed = await this.cloudinary.destroy(asset)
      } catch (error) {
        result.failed++
        await this.recordFailure(asset, error)
        continue
      }
      if (existed) result.destroyed++
      await this.forget(asset, existed)
    }
    return result
  }

  /** Retente les fichiers en attente, les moins récemment essayés d'abord. */
  async drain(limit: number = FILE_DELETION_BATCH_SIZE): Promise<FileDeletionResult> {
    const rows = await PendingFileDeletion.query()
      .orderByRaw('last_attempt_at ASC NULLS FIRST')
      .orderBy('id', 'asc')
      .limit(limit)
    return this.destroy(rows.map(assetOf))
  }

  /** Nombre de fichiers en attente de suppression. */
  async pendingCount(): Promise<number> {
    const [row] = await PendingFileDeletion.query().count('* as total')
    return Number(row.$extras.total)
  }

  /**
   * Retire le fichier de l'outbox (un échec ici sera rattrapé par le job). Un
   * fichier absent n'est retiré qu'après le délai de grâce.
   */
  private async forget(asset: CloudinaryAsset, existed: boolean): Promise<void> {
    const cutoff = DateTime.now().minus({ hours: FILE_DELETION_ABSENT_GRACE_HOURS })
    try {
      await PendingFileDeletion.query()
        .where('publicId', asset.publicId)
        .if(!existed, (query) => query.where('createdAt', '<', cutoff.toSQL()!))
        .delete()
    } catch (error) {
      // Fichier déjà détruit : au pire, le job le retentera (déjà absent → retiré).
      logger.warn('File deletion outbox: row cleanup failed')
      reportError(error, { tags: { feature: 'file_deletion' } })
    }
  }

  /** Inscrit ou met à jour l'échec ; ne lève jamais (la boucle doit continuer). */
  private async recordFailure(asset: CloudinaryAsset, error: unknown): Promise<void> {
    let attempts = 1
    try {
      await db.rawQuery(
        `INSERT INTO pending_file_deletions
           (public_id, resource_type, delivery_type, attempts, last_attempt_at, created_at, updated_at)
         VALUES (?, ?, ?, 1, now(), now(), now())
         ON CONFLICT (public_id) DO UPDATE
           SET attempts = pending_file_deletions.attempts + 1,
               last_attempt_at = now(),
               updated_at = now()`,
        [asset.publicId, asset.resourceType, asset.deliveryType]
      )
      const row = await PendingFileDeletion.findBy('publicId', asset.publicId)
      attempts = row?.attempts ?? 1
    } catch (recordError) {
      logger.error('File deletion outbox: failure could not be recorded')
      reportError(recordError, { tags: { feature: 'file_deletion' } })
    }
    logger.warn({ resourceType: asset.resourceType, attempts }, 'Cloudinary file deletion failed')
    if (FILE_DELETION_REPORTED_ATTEMPTS.includes(attempts)) {
      reportError(error, { tags: { feature: 'file_deletion' }, extra: { attempts } })
    }
  }
}
