import PendingFileDeletion from '#models/pending_file_deletion'
import { CloudinaryService } from '#services/cloudinary_service'
import { reportError } from '#services/error_tracking_service'
import type { CloudinaryAsset } from '#shared/types/storage/cloudinary'
import type { FileDeletionResult } from '#shared/types/storage/file_deletion'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/** Fichiers retentés par exécution de `ProcessPendingFileDeletionsJob`. */
export const FILE_DELETION_BATCH_SIZE = 200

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
   * Supprime chaque fichier, l'un après l'autre. Succès (ou fichier déjà
   * absent) : retiré de l'outbox. Échec : inscrit ou mis à jour, signalé,
   * puis on passe au suivant.
   */
  async destroy(assets: CloudinaryAsset[]): Promise<FileDeletionResult> {
    const result: FileDeletionResult = { destroyed: 0, failed: 0 }
    // Suppressions enchaînées : une erreur ne doit pas arrêter les suivantes.
    for (const asset of assets) {
      try {
        if (await this.cloudinary.destroy(asset)) result.destroyed++
        await PendingFileDeletion.query().where('publicId', asset.publicId).delete()
      } catch (error) {
        result.failed++
        await this.recordFailure(asset)
        logger.warn({ resourceType: asset.resourceType }, 'Cloudinary file deletion failed')
        reportError(error, { tags: { feature: 'file_deletion' } })
      }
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

  private async recordFailure(asset: CloudinaryAsset): Promise<void> {
    const row = await PendingFileDeletion.firstOrNew(
      { publicId: asset.publicId },
      { ...asset, attempts: 0 }
    )
    row.attempts += 1
    row.lastAttemptAt = DateTime.now()
    await row.save()
  }
}
