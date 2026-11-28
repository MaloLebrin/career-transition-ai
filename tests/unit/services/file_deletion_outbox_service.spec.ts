import { PendingFileDeletionFactory } from '#database/factories/pending_file_deletion_factory'
import ProcessPendingFileDeletionsJob from '#jobs/process_pending_file_deletions_job'
import PendingFileDeletion from '#models/pending_file_deletion'
import { setErrorReporter } from '#services/error_tracking_service'
import {
  FILE_DELETION_ABSENT_GRACE_HOURS,
  FILE_DELETION_REPORTED_ATTEMPTS,
  FileDeletionOutboxService,
} from '#services/file_deletion_outbox_service'
import type { CloudinaryAsset } from '#shared/types/storage/cloudinary'
import {
  type FakeCloudinary,
  restoreCloudinary,
  swapFakeCloudinary,
} from '#tests/support/fake_cloudinary'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/**
 * Outbox des suppressions Cloudinary (#175) : un fichier qui n'a pas pu être
 * supprimé reste inscrit, est signalé, et le job le retente sans que l'échec
 * d'un fichier n'arrête les autres.
 */

function asset(name: string): CloudinaryAsset {
  return {
    publicId: `career-transition/dev/organizations/1/exports/${name}.pdf`,
    resourceType: 'raw',
    deliveryType: 'authenticated',
  }
}

async function stored(cloud: FakeCloudinary, ...names: string[]): Promise<CloudinaryAsset[]> {
  const assets = names.map(asset)
  await Promise.all(assets.map((a) => cloud.uploadBuffer(new Uint8Array([1]), a)))
  return assets
}

async function pendingIds(): Promise<string[]> {
  const rows = await PendingFileDeletion.query().orderBy('publicId')
  return rows.map((row) => row.publicId)
}

test.group('FileDeletionOutboxService', (group) => {
  let cloud: FakeCloudinary
  let outbox: FileDeletionOutboxService
  let reported: unknown[]
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(async () => {
    cloud = swapFakeCloudinary()
    outbox = await app.container.make(FileDeletionOutboxService)
    reported = []
    const previous = setErrorReporter({ capture: (error) => reported.push(error) })
    return () => {
      setErrorReporter(previous)
      restoreCloudinary()
    }
  })

  test('enqueue inscrit les fichiers sans doublon, dans la transaction donnée', async ({
    assert,
  }) => {
    const [a, b] = [asset('a'), asset('b')]

    await db.transaction(async (trx) => {
      await outbox.enqueue([a, b], trx)
      await outbox.enqueue([a], trx)
    })
    await outbox.enqueue([])

    assert.deepEqual(await pendingIds(), [a.publicId, b.publicId])
    assert.equal(await outbox.pendingCount(), 2)
  })

  test('enqueue annulé avec la transaction : rien ne reste inscrit', async ({ assert }) => {
    await db
      .transaction(async (trx) => {
        await outbox.enqueue([asset('a')], trx)
        throw new Error('rollback')
      })
      .catch(() => {})

    assert.equal(await outbox.pendingCount(), 0)
  })

  test('destroy supprime les fichiers et les retire de l’outbox', async ({ assert }) => {
    const assets = await stored(cloud, 'a', 'b')
    await outbox.enqueue(assets)

    const result = await outbox.destroy(assets)

    assert.deepEqual(result, { destroyed: 2, failed: 0 })
    assert.isFalse(cloud.has(assets[0].publicId))
    assert.equal(await outbox.pendingCount(), 0)
    assert.lengthOf(reported, 0)
  })

  test('fichier absent : gardé pendant le délai de grâce (upload tardif), retiré ensuite', async ({
    assert,
  }) => {
    const late = asset('late')
    const old = asset('old')
    await outbox.enqueue([late])
    await PendingFileDeletionFactory.merge({
      ...old,
      createdAt: DateTime.now().minus({ hours: FILE_DELETION_ABSENT_GRACE_HOURS + 1 }),
    }).create()

    const result = await outbox.destroy([late, old])

    assert.deepEqual(result, { destroyed: 0, failed: 0 })
    assert.deepEqual(await pendingIds(), [late.publicId])

    // Un job d'export en vol téléverse le PDF après la purge : le passage suivant le supprime.
    await cloud.uploadBuffer(new Uint8Array([1]), late)
    assert.deepEqual(await outbox.drain(), { destroyed: 1, failed: 0 })
    assert.isFalse(cloud.has(late.publicId))
    assert.equal(await outbox.pendingCount(), 0)
  })

  test('un échec est signalé, inscrit, et n’arrête pas les suivants', async ({ assert }) => {
    const [failing, ok] = await stored(cloud, 'failing', 'ok')
    cloud.failingDestroys.add(failing.publicId)

    // Fichier jamais inscrit : l'échec l'ajoute à l'outbox.
    const result = await outbox.destroy([failing, ok])

    assert.deepEqual(result, { destroyed: 1, failed: 1 })
    assert.isTrue(cloud.has(failing.publicId))
    assert.isFalse(cloud.has(ok.publicId))
    assert.lengthOf(reported, 1)
    const row = await PendingFileDeletion.findByOrFail('publicId', failing.publicId)
    assert.equal(row.attempts, 1)
    assert.isNotNull(row.lastAttemptAt)
    assert.equal(row.resourceType, 'raw')
    assert.equal(row.deliveryType, 'authenticated')

    await outbox.destroy([failing])
    await row.refresh()
    assert.equal(row.attempts, 2)
  })

  test('drain retente les fichiers en attente, les moins récemment essayés d’abord', async ({
    assert,
  }) => {
    const [recent, old, fresh] = await stored(cloud, 'recent', 'old', 'fresh')
    await PendingFileDeletionFactory.merge({
      ...recent,
      attempts: 1,
      lastAttemptAt: DateTime.now(),
    }).create()
    await PendingFileDeletionFactory.merge({
      ...old,
      attempts: 3,
      lastAttemptAt: DateTime.now().minus({ days: 1 }),
    }).create()
    await PendingFileDeletionFactory.merge({ ...fresh }).create()

    const result = await outbox.drain(2)

    assert.deepEqual(result, { destroyed: 2, failed: 0 })
    assert.deepEqual(
      cloud.destroyed.map((a) => a.publicId),
      [fresh.publicId, old.publicId]
    )
    assert.deepEqual(await pendingIds(), [recent.publicId])
  })

  test('le job vide l’outbox et laisse en attente ce qui échoue encore', async ({ assert }) => {
    const [failing, ok] = await stored(cloud, 'failing', 'ok')
    await outbox.enqueue([failing, ok])
    cloud.failingDestroys.add(failing.publicId)

    await ProcessPendingFileDeletionsJob.dispatch({}).run()

    assert.deepEqual(await pendingIds(), [failing.publicId])
    assert.isFalse(cloud.has(ok.publicId))

    cloud.failingDestroys.clear()
    await ProcessPendingFileDeletionsJob.dispatch({ limit: 10 }).run()

    assert.equal(await outbox.pendingCount(), 0)
    assert.isFalse(cloud.has(failing.publicId))
  })

  test('signale le premier échec puis une relance, pas à chaque tentative', async ({ assert }) => {
    const [failing] = await stored(cloud, 'failing')
    cloud.failingDestroys.add(failing.publicId)
    const last = Math.max(...FILE_DELETION_REPORTED_ATTEMPTS)

    // Tentatives enchaînées : chacune incrémente `attempts`.
    for (let i = 0; i < last + 2; i++) await outbox.destroy([failing])

    const row = await PendingFileDeletion.findByOrFail('publicId', failing.publicId)
    assert.equal(row.attempts, last + 2)
    assert.lengthOf(reported, FILE_DELETION_REPORTED_ATTEMPTS.length)
  })

  test('une inscription d’échec impossible n’arrête pas les suppressions suivantes', async ({
    assert,
  }) => {
    const [failing, ok] = await stored(cloud, 'failing', 'ok')
    cloud.failingDestroys.add(failing.publicId)
    const originalFindBy = PendingFileDeletion.findBy
    // Simule une base indisponible au moment d'inscrire l'échec.
    PendingFileDeletion.findBy = (async () => {
      throw new Error('db down')
    }) as typeof PendingFileDeletion.findBy

    let result
    try {
      result = await outbox.destroy([failing, ok])
    } finally {
      PendingFileDeletion.findBy = originalFindBy
    }

    assert.deepEqual(result, { destroyed: 1, failed: 1 })
    assert.isFalse(cloud.has(ok.publicId))
    // Erreur d'inscription + erreur Cloudinary (premier échec).
    assert.lengthOf(reported, 2)
  })

  test('fichier détruit mais ligne non retirée : compté détruit, jamais en échec', async ({
    assert,
  }) => {
    const [a] = await stored(cloud, 'a')
    await outbox.enqueue([a])
    const originalQuery = PendingFileDeletion.query
    PendingFileDeletion.query = (() => {
      throw new Error('db down')
    }) as unknown as typeof PendingFileDeletion.query

    let result
    try {
      result = await outbox.destroy([a])
    } finally {
      PendingFileDeletion.query = originalQuery
    }

    assert.deepEqual(result, { destroyed: 1, failed: 0 })
    assert.isFalse(cloud.has(a.publicId))
    // La ligne reste : le job la retirera (fichier déjà absent, passé le délai de grâce).
    assert.equal(await outbox.pendingCount(), 1)
    await PendingFileDeletion.query()
      .where('publicId', a.publicId)
      .update({ created_at: DateTime.now().minus({ days: 2 }).toSQL() })
    await outbox.drain()
    assert.equal(await outbox.pendingCount(), 0)
  })
})
