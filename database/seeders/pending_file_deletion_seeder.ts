import PendingFileDeletion from '#models/pending_file_deletion'
import { cloudinaryEnvRoot } from '#services/cloudinary_service'
import { MEDIA_DELIVERY_TYPES, MEDIA_RESOURCE_TYPES } from '#shared/constants/media'
import { BaseSeeder } from '@adonisjs/lucid/seeders'
import { DateTime } from 'luxon'

/**
 * Outbox des suppressions Cloudinary (#175) : deux fichiers fictifs (jamais
 * téléversés) pour voir `ProcessPendingFileDeletionsJob` à l'œuvre en local
 * (`node ace db:seed`, puis `pnpm dev:worker:all`) — un fichier jamais essayé,
 * un autre déjà en échec. Absents du stockage, leurs lignes sont retirées une
 * fois passé le délai de grâce (`FILE_DELETION_ABSENT_GRACE_HOURS`).
 * Rejouable : aucun doublon (`public_id` unique).
 */
export default class PendingFileDeletionSeeder extends BaseSeeder {
  async run() {
    const exportsRoot = `${cloudinaryEnvRoot()}/organizations/0/exports`
    const file = {
      resourceType: MEDIA_RESOURCE_TYPES.RAW,
      deliveryType: MEDIA_DELIVERY_TYPES.AUTHENTICATED,
    }
    await PendingFileDeletion.fetchOrCreateMany(
      'publicId',
      [
        { ...file, publicId: `${exportsRoot}/pdf_export_900001.pdf`, attempts: 0 },
        {
          ...file,
          publicId: `${exportsRoot}/pdf_export_900002.pdf`,
          attempts: 3,
          lastAttemptAt: DateTime.now().minus({ hours: 2 }),
        },
      ],
      { client: this.client }
    )
  }
}
