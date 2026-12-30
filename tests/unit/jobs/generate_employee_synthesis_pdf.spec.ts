import Employee from '#models/employee'
import EmployeeSynthesis from '#models/employee_synthesis'
import Organization from '#models/organization'
import PdfExport from '#models/pdf_export'
import PendingFileDeletion from '#models/pending_file_deletion'
import User from '#models/user'
import GenerateEmployeeSynthesisPdf, {
  claimPendingPdfExport,
  reclaimStalledPdfExport,
  RESULTS_LOCKED_MESSAGE,
} from '#jobs/generate_employee_synthesis_pdf'
import Notification from '#models/notification'
import { NotificationService } from '#services/notification_service'
import { setErrorReporter, type ErrorContext } from '#services/error_tracking_service'
import { DateTime } from 'luxon'
import transmit from '@adonisjs/transmit/services/main'
import { createB2cCandidate } from '#tests/support/actors'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import { PDF_EXPORT_FAILED_MESSAGE, PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { pdfExportKey } from '#services/pdf_storage_service'
import testUtils from '@adonisjs/core/services/test_utils'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { TRANSMIT_PG_CHANNEL } from '#shared/constants/runtime_stores'
import { MemoryTransport } from '@boringnode/bus/transports/memory'
import { test } from '@japa/runner'

// ─── helpers ──────────────────────────────────────────────────────────────────

async function seedFullScenario(prefix: string) {
  const ts = Date.now()
  const org = await Organization.create({
    name: `${prefix} Org`,
    slug: `${prefix}-${ts}`,
    logoUrl: null,
  })
  const advisor = await User.create({
    organizationId: org.id,
    email: `${prefix}-advisor-${ts}@example.com`,
    password: 'secretsecret',
    name: 'Advisor',
    role: USERS_ROLES.ADVISOR as any,
  })
  const empUser = await User.create({
    organizationId: org.id,
    email: `${prefix}-emp-${ts}@example.com`,
    password: 'secretsecret',
    name: 'Emp',
    role: USERS_ROLES.EMPLOYEE as any,
  })
  const employee = await Employee.create({
    organizationId: org.id,
    advisorId: advisor.id,
    userId: empUser.id,
    name: 'PDF User',
    email: `${prefix}-pdfuser-${ts}@example.com`,
    currentRole: 'Dev',
    targetRole: null,
    summary: null,
    advisorNotes: null,
    status: 'active',
    onboarded: true,
  })
  await EmployeeSynthesis.create({
    organizationId: org.id,
    employeeId: employee.id,
    shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    sharedAt: null,
    sharedByUserId: advisor.id,
    expertCommentsShared: 'Tout va bien',
    expertNotesInternal: 'Notes internes',
    executiveSummaryOverride: null,
  })
  return { org, advisor, empUser, employee }
}

async function createPendingExport(
  userId: number,
  orgId: number,
  employeeId: number,
  advisorUserId: number | null = null
) {
  return PdfExport.create({
    userId,
    organizationId: orgId,
    employeeId,
    advisorUserId,
    status: PDF_EXPORT_STATUSES.PENDING,
  })
}

// ─── succes ───────────────────────────────────────────────────────────────────

test.group('GenerateEmployeeSynthesisPdf job — succes', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('passe en COMPLETED avec filePath et fileName definis', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-ok')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    const updated = await PdfExport.findOrFail(pdfExport.id)
    if (updated.status !== PDF_EXPORT_STATUSES.COMPLETED) {
      assert.fail(
        `Statut inattendu : ${updated.status} — erreur : ${updated.errorMessage ?? 'n/a'}`
      )
    }
    assert.equal(updated.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.isString(updated.filePath)
    assert.isNotEmpty(updated.filePath)
    assert.isString(updated.fileName)
    assert.isNotEmpty(updated.fileName)
    assert.isNotNull(updated.startedAt)
    assert.isNotNull(updated.finishedAt)
    // Empreinte du contenu repris (#222) : la même que celle de la page.
    const { contentFingerprint } = await new EmployeeSynthesisService().buildForCandidate({
      organizationId: org.id,
      employeeId: employee.id,
    })
    assert.equal(updated.contentFingerprint, contentFingerprint)
    assert.isNull(updated.errorMessage)
  })

  test('écrit le PDF privé sur Cloudinary sous un public_id sans nom (issue #49)', async ({
    assert,
  }) => {
    const cloud = swapFakeCloudinary()
    const { org, advisor, employee } = await seedFullScenario('job-storage')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    const updated = await PdfExport.findOrFail(pdfExport.id)
    assert.equal(updated.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.equal(updated.filePath, pdfExportKey(org.id, pdfExport.id))
    assert.notInclude(updated.filePath!, employee.name)
    assert.deepEqual(cloud.uploaded, [
      { publicId: updated.filePath!, resourceType: 'raw', deliveryType: 'authenticated' },
    ])
    const bytes = cloud.files.get(updated.filePath!)!.bytes
    assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), '%PDF-')
    assert.equal(updated.size, bytes.byteLength)
  })

  test('supporte les caracteres non WinAnsi (ex: fleche) via sanitation', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-unicode')
    employee.targetRole = 'Lead Developer / Formateur tech'
    await employee.save()
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    const updated = await PdfExport.findOrFail(pdfExport.id)
    if (updated.status !== PDF_EXPORT_STATUSES.COMPLETED) {
      assert.fail(
        `Statut inattendu : ${updated.status} — erreur : ${updated.errorMessage ?? 'n/a'}`
      )
    }
    assert.equal(updated.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.isString(updated.filePath)
    assert.isNotEmpty(updated.filePath)
  })

  test('le nom du fichier contient le nom de employe', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-filename')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    const updated = await PdfExport.findOrFail(pdfExport.id)
    if (updated.status !== PDF_EXPORT_STATUSES.COMPLETED) {
      assert.fail(`Statut inattendu : ${updated.status}`)
    }
    assert.include(updated.fileName!, 'PDF_User')
    assert.include(updated.fileName!, '.pdf')
  })
})

// ─── transitions d'etat ───────────────────────────────────────────────────────

test.group('GenerateEmployeeSynthesisPdf job — transitions detat', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('startedAt et finishedAt sont definis apres execution', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-dates')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    const before = new Date()
    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    const updated = await PdfExport.findOrFail(pdfExport.id)
    if (updated.status !== PDF_EXPORT_STATUSES.COMPLETED) {
      assert.fail(`Statut inattendu : ${updated.status}`)
    }
    const startedAt = updated.startedAt?.toJSDate()
    const finishedAt = updated.finishedAt?.toJSDate()

    assert.isNotNull(startedAt)
    assert.isNotNull(finishedAt)
    assert.isAtLeast(startedAt!.getTime(), before.getTime() - 5000)
    assert.isAtLeast(finishedAt!.getTime(), startedAt!.getTime())
  })
})

// ─── echec ────────────────────────────────────────────────────────────────────

test.group('GenerateEmployeeSynthesisPdf job — echec', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('essais épuisés : FAILED avec un motif générique, détail au suivi des erreurs (#174)', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-fail')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    // Monkey-patch natif sans dependance externe
    let calls = 0
    const original = EmployeeSynthesisService.prototype.buildForCandidate
    EmployeeSynthesisService.prototype.buildForCandidate = async () => {
      calls++
      throw new Error('ECONNRESET pg://internal-host:5432 Service PDF indisponible')
    }
    const reports: Array<{ error: unknown; context: ErrorContext }> = []
    const previous = setErrorReporter({
      capture: (error, context) => reports.push({ error, context }),
    })

    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    } catch {
      // le driver sync n'est pas censé relancer, mais on reste tolérant
    } finally {
      EmployeeSynthesisService.prototype.buildForCandidate = original
      setErrorReporter(previous)
    }

    const updated = await PdfExport.findOrFail(pdfExport.id)
    assert.equal(updated.status, PDF_EXPORT_STATUSES.FAILED)
    assert.equal(updated.errorMessage, PDF_EXPORT_FAILED_MESSAGE)
    assert.notInclude(updated.errorMessage!, 'ECONNRESET')
    assert.isNotNull(updated.finishedAt)
    // Chaque nouvel essai a pu reprendre l'export (remis en `pending` après l'échec).
    assert.equal(calls, 3)
    const report = reports.find((r) => r.context.tags?.job === 'GenerateEmployeeSynthesisPdf')
    assert.exists(report)
    assert.include((report!.error as Error).message, 'ECONNRESET')
    assert.deepEqual(report!.context.extra, { pdfExportId: pdfExport.id })
  })

  test('un échec puis un succès au nouvel essai : COMPLETED, sans motif d’échec', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-retry-ok')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    let calls = 0
    const original = EmployeeSynthesisService.prototype.buildForCandidate
    EmployeeSynthesisService.prototype.buildForCandidate = async function (this: any, input) {
      calls++
      if (calls === 1) throw new Error('panne passagère')
      return original.call(this, input)
    }
    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    } finally {
      EmployeeSynthesisService.prototype.buildForCandidate = original
    }

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.isNull(pdfExport.errorMessage)
    assert.equal(calls, 2)
  })

  test('une notification en échec ne fait ni rejouer ni échouer un export terminé (#174)', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-notif-fail')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    const cloud = swapFakeCloudinary()

    const original = NotificationService.prototype.notify
    NotificationService.prototype.notify = async () => {
      throw new Error('SMTP down')
    }
    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    } finally {
      NotificationService.prototype.notify = original
    }

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.lengthOf(cloud.uploaded, 1, 'un seul PDF généré')
  })
})

// ─── forfait des particuliers (#101) ──────────────────────────────────────────

test.group('GenerateEmployeeSynthesisPdf job — droit disparu (#101)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('B2C sans forfait : FAILED avec un motif explicite, aucun PDF, pas de relance', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate()
    const pdfExport = await createPendingExport(user.id, employee.organizationId, employee.id)

    await assert.doesNotReject(() =>
      GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    )

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.FAILED)
    assert.equal(pdfExport.errorMessage, RESULTS_LOCKED_MESSAGE)
    assert.isNull(pdfExport.filePath)
    assert.isNotNull(pdfExport.finishedAt)
  })

  test('B2C payé : PDF généré comme pour un B2B', async ({ assert }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    const pdfExport = await createPendingExport(user.id, employee.organizationId, employee.id)

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.isNotNull(pdfExport.filePath)
  })

  test('contains_expert_texts suit le contenu du PDF, brouillon puis partagée', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    const scope = { organizationId: employee.organizationId, employeeId: employee.id }
    const synthesis = await new EmployeeSynthesisService().getOrCreateRow(scope)
    const generate = async () => {
      const pdfExport = await createPendingExport(user.id, employee.organizationId, employee.id)
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
      await pdfExport.refresh()
      return pdfExport.containsExpertTexts
    }

    await synthesis.merge({ expertCommentsShared: 'Commentaire' }).save()
    assert.isFalse(await generate())
    await synthesis.merge({ shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED }).save()
    assert.isTrue(await generate())
  })
})

// ─── relais worker → web (#172) ───────────────────────────────────────────────

test.group('GenerateEmployeeSynthesisPdf job — relais des diffusions vers le web', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  /**
   * Le job tourne ici, hors de tout process HTTP, comme dans le worker. Le
   * « process web » est un second abonné du bus de Transmit (`memory` en
   * test, `postgres` en production) : il ne reçoit le message que si la
   * diffusion du job passe par le transport — avec `transport: null`, rien.
   */
  test('« PDF prêt » et la notification atteignent un abonné d’un autre process', async ({
    assert,
    cleanup,
  }) => {
    const web = new MemoryTransport().setId('web-process')
    const received: Array<{ channel: string; payload: any }> = []
    await web.subscribe(TRANSMIT_PG_CHANNEL, (message: any) => {
      received.push({ channel: message.channel, payload: message.payload })
    })
    cleanup(() => web.unsubscribe(TRANSMIT_PG_CHANNEL))

    const { org, advisor, employee } = await seedFullScenario('job-relay')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    const exportEvents = received.filter((m) => m.channel === `users/${advisor.id}/pdf-exports`)
    assert.deepEqual(
      exportEvents.map((m) => m.payload.status),
      [PDF_EXPORT_STATUSES.PROCESSING, PDF_EXPORT_STATUSES.COMPLETED]
    )
    assert.isTrue(
      received.some((m) => m.channel === `organizations/${org.id}/pdf-exports`),
      'canal d’organisation relayé'
    )
    const notification = received.find((m) => m.channel === `users/${advisor.id}/notifications`)
    assert.exists(notification, 'notification « export PDF prêt » relayée')
  })
})

// ─── idempotence (#174) ───────────────────────────────────────────────────────

test.group('GenerateEmployeeSynthesisPdf job — idempotence (#174)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('rejoué sur un export COMPLETED : ni nouveau PDF, ni nouvelle notification', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-replay')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    const finishedAt = pdfExport.finishedAt!.toISO()
    const notificationsBefore = await Notification.query().where('user_id', advisor.id)

    const cloud = swapFakeCloudinary()
    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.equal(pdfExport.finishedAt!.toISO(), finishedAt)
    assert.lengthOf(cloud.uploaded, 0)
    const notificationsAfter = await Notification.query().where('user_id', advisor.id)
    assert.lengthOf(notificationsAfter, notificationsBefore.length)
  })

  test('export déjà pris par un autre job (PROCESSING) : le doublon sort sans rien faire', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-dup')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    pdfExport.status = PDF_EXPORT_STATUSES.PROCESSING
    pdfExport.startedAt = DateTime.now()
    await pdfExport.save()

    const cloud = swapFakeCloudinary()
    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.PROCESSING)
    assert.lengthOf(cloud.uploaded, 0)
  })

  test('export en échec ou supprimé : rien à faire', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-gone')
    const failed = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    failed.status = PDF_EXPORT_STATUSES.FAILED
    failed.errorMessage = PDF_EXPORT_FAILED_MESSAGE
    await failed.save()

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: failed.id }).toQueue('pdfs')
    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: 987654321 }).toQueue('pdfs')

    await failed.refresh()
    assert.equal(failed.status, PDF_EXPORT_STATUSES.FAILED)
  })

  test('claimPendingPdfExport : une seule prise réussit', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-claim')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    const results = await Promise.all([
      claimPendingPdfExport(pdfExport.id),
      claimPendingPdfExport(pdfExport.id),
    ])

    assert.deepEqual(results.map(Boolean).sort(), [false, true])
    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.PROCESSING)
    assert.isNotNull(pdfExport.startedAt)
  })
})

/** Job hydraté à la main : contexte choisi (redistribution, dernier essai). */
function hydratedJob(
  pdfExportId: number,
  context: { attempt?: number; stalledCount?: number } = {}
) {
  const job = new GenerateEmployeeSynthesisPdf()
  job.$hydrate({ pdfExportId }, {
    jobId: `test-${pdfExportId}`,
    name: 'GenerateEmployeeSynthesisPdf',
    attempt: context.attempt ?? 1,
    queue: 'pdfs',
    priority: 5,
    acquiredAt: new Date(),
    stalledCount: context.stalledCount ?? 0,
  } as any)
  return job
}

// ─── courses et pannes (revue #174) ───────────────────────────────────────────

test.group('GenerateEmployeeSynthesisPdf job — courses et pannes (#174)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('bus temps réel en panne : l’export est quand même généré et notifié', async ({
    assert,
    cleanup,
  }) => {
    const original = transmit.broadcast
    transmit.broadcast = (() => {
      throw new Error('bus indisponible')
    }) as typeof transmit.broadcast
    cleanup(() => {
      transmit.broadcast = original
    })
    const { org, advisor, employee } = await seedFullScenario('job-bus-down')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    const notifications = await Notification.query().where('user_id', advisor.id)
    assert.lengthOf(notifications, 1)
  })

  test('export balayé en `failed` pendant une génération lente : ni écrasé, ni notifié, fichier retiré', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-swept')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    const cloud = swapFakeCloudinary()

    const original = EmployeeSynthesisService.prototype.buildForCandidate
    EmployeeSynthesisService.prototype.buildForCandidate = async function (this: any, input) {
      // Le balayage passe pendant la génération.
      await PdfExport.query()
        .where('id', pdfExport.id)
        .update({ status: PDF_EXPORT_STATUSES.FAILED, error_message: PDF_EXPORT_FAILED_MESSAGE })
      return original.call(this, input)
    }
    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    } finally {
      EmployeeSynthesisService.prototype.buildForCandidate = original
    }

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.FAILED)
    assert.isNull(pdfExport.filePath)
    assert.lengthOf(await Notification.query().where('user_id', advisor.id), 0)
    assert.isFalse(cloud.files.has(pdfExportKey(org.id, pdfExport.id)), 'fichier orphelin retiré')
  })

  test('#175 : export perdu dont le fichier ne peut être retiré → inscrit dans l’outbox', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-swept-outbox')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    const cloud = swapFakeCloudinary()
    const key = pdfExportKey(org.id, pdfExport.id)
    cloud.failingDestroys.add(key)

    const original = EmployeeSynthesisService.prototype.buildForCandidate
    EmployeeSynthesisService.prototype.buildForCandidate = async function (this: any, input) {
      await PdfExport.query()
        .where('id', pdfExport.id)
        .update({ status: PDF_EXPORT_STATUSES.FAILED, error_message: PDF_EXPORT_FAILED_MESSAGE })
      return original.call(this, input)
    }
    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    } finally {
      EmployeeSynthesisService.prototype.buildForCandidate = original
    }

    assert.isTrue(cloud.files.has(key))
    const pending = await PendingFileDeletion.all()
    assert.deepEqual(
      pending.map((row) => row.publicId),
      [key]
    )
  })

  test('export relancé puis terminé par un autre job pendant la génération : fichier conservé', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-reused')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    const cloud = swapFakeCloudinary()
    const key = pdfExportKey(org.id, pdfExport.id)

    const original = EmployeeSynthesisService.prototype.buildForCandidate
    EmployeeSynthesisService.prototype.buildForCandidate = async function (this: any, input) {
      await PdfExport.query()
        .where('id', pdfExport.id)
        .update({ status: PDF_EXPORT_STATUSES.COMPLETED, file_path: key })
      return original.call(this, input)
    }
    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    } finally {
      EmployeeSynthesisService.prototype.buildForCandidate = original
    }

    assert.isTrue(cloud.files.has(key))
    assert.lengthOf(await Notification.query().where('user_id', advisor.id), 0)
  })

  test('une notification en échec n’empêche pas de notifier l’autre destinataire', async ({
    assert,
  }) => {
    const { org, advisor, empUser, employee } = await seedFullScenario('job-notif-partial')
    const pdfExport = await createPendingExport(empUser.id, org.id, employee.id, advisor.id)

    const original = NotificationService.prototype.notify
    NotificationService.prototype.notify = async function (this: any, input) {
      if (input.userId === empUser.id) throw new Error('SMTP down')
      return original.call(this, input)
    }
    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue('pdfs')
    } finally {
      NotificationService.prototype.notify = original
    }

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.lengthOf(await Notification.query().where('user_id', advisor.id), 1)
  })

  test('failed() ne touche pas un export qu’un autre job est en train de générer', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-failed-race')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    // Un doublon a pris l'export entre la remise en attente et `failed()`.
    assert.isNotNull(await claimPendingPdfExport(pdfExport.id))

    await hydratedJob(pdfExport.id, { attempt: 3 }).failed(new Error('dernier essai'))

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.PROCESSING)
    assert.isNull(pdfExport.errorMessage)
  })

  test('failed() passe en échec un export resté en attente', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-failed-pending')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)

    await hydratedJob(pdfExport.id, { attempt: 3 }).failed(new Error('dernier essai'))

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.FAILED)
    assert.equal(pdfExport.errorMessage, PDF_EXPORT_FAILED_MESSAGE)
  })

  test('job redistribué après l’arrêt du worker : reprend l’export resté `processing`', async ({
    assert,
  }) => {
    const { org, advisor, employee } = await seedFullScenario('job-stalled')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    assert.isNotNull(await claimPendingPdfExport(pdfExport.id)) // worker tué ensuite

    await hydratedJob(pdfExport.id, { stalledCount: 1 }).execute()

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.isNotNull(pdfExport.filePath)
  })

  test('sans redistribution, un export `processing` n’est pas repris', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-not-stalled')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    assert.isNotNull(await claimPendingPdfExport(pdfExport.id))

    await hydratedJob(pdfExport.id).execute()

    await pdfExport.refresh()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.PROCESSING)
  })

  test('reclaimStalledPdfExport : seulement un export `processing`', async ({ assert }) => {
    const { org, advisor, employee } = await seedFullScenario('job-reclaim')
    const pdfExport = await createPendingExport(advisor.id, org.id, employee.id, advisor.id)
    assert.isNull(await reclaimStalledPdfExport(pdfExport.id))
    await claimPendingPdfExport(pdfExport.id)
    assert.isNotNull(await reclaimStalledPdfExport(pdfExport.id))
  })
})
