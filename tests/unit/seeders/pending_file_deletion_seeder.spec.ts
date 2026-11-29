import PendingFileDeletionSeeder from '#database/seeders/pending_file_deletion_seeder'
import PendingFileDeletion from '#models/pending_file_deletion'
import { isPdfExportKey } from '#services/pdf_storage_service'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

test.group('PendingFileDeletionSeeder (#175)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('inscrit deux fichiers d’export fictifs, sans doublon au second passage', async ({
    assert,
  }) => {
    await new PendingFileDeletionSeeder(db.connection()).run()
    await new PendingFileDeletionSeeder(db.connection()).run()

    const rows = await PendingFileDeletion.query().orderBy('publicId')
    assert.lengthOf(rows, 2)
    assert.isTrue(rows.every((row) => isPdfExportKey(row.publicId)))
    assert.deepEqual(
      rows.map((row) => row.attempts),
      [0, 3]
    )
  })
})
