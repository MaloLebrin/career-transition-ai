import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import PdfExport from '#models/pdf_export'
import { StalePdfExportsService } from '#services/stale_pdf_exports_service'
import GenerateEmployeeSynthesisPdf from '#jobs/generate_employee_synthesis_pdf'
import { setErrorReporter, type ErrorContext } from '#services/error_tracking_service'
import transmit from '@adonisjs/transmit/services/main'
import {
  PDF_EXPORT_FAILED_MESSAGE,
  PDF_EXPORT_STALE_MINUTES,
  PDF_EXPORT_STATUSES,
  type PdfExportStatus,
} from '#shared/constants/pdf_export'
import { createAdvisor, createEmployeeFor } from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const service = new StalePdfExportsService()

async function seed() {
  const advisor = await createAdvisor()
  const employee = await createEmployeeFor(advisor)
  await EmployeeSynthesisFactory.merge({
    organizationId: advisor.organizationId,
    employeeId: employee.id,
    shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
  }).create()
  return { advisor, employee }
}

/** Export dont `started_at` / `updated_at` remontent à `minutesAgo` minutes. */
async function exportAged(status: PdfExportStatus, minutesAgo: number) {
  const { advisor, employee } = await seed()
  const pdf = await PdfExportFactory.merge({
    userId: advisor.id,
    organizationId: advisor.organizationId,
    employeeId: employee.id,
    advisorUserId: advisor.id,
    status,
  }).create()
  const at = DateTime.now().minus({ minutes: minutesAgo }).toSQL()
  await db
    .from('pdf_exports')
    .where('id', pdf.id)
    .update({
      started_at: status === PDF_EXPORT_STATUSES.PROCESSING ? at : null,
      updated_at: at,
      created_at: at,
    })
  return pdf
}

test.group('StalePdfExportsService.recover (#174)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('un export PROCESSING ancien passe en FAILED avec le motif générique', async ({
    assert,
  }) => {
    const pdf = await exportAged(PDF_EXPORT_STATUSES.PROCESSING, PDF_EXPORT_STALE_MINUTES + 5)

    const result = await service.recover()

    await pdf.refresh()
    assert.equal(pdf.status, PDF_EXPORT_STATUSES.FAILED)
    assert.equal(pdf.errorMessage, PDF_EXPORT_FAILED_MESSAGE)
    assert.isNotNull(pdf.finishedAt)
    assert.deepEqual(result, { requeued: 0, failed: 1 })
  })

  test('un export PENDING ancien est remis en file et généré (queue sync)', async ({ assert }) => {
    const pdf = await exportAged(PDF_EXPORT_STATUSES.PENDING, PDF_EXPORT_STALE_MINUTES + 5)

    const result = await service.recover()

    await pdf.refresh()
    assert.equal(pdf.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.isNotNull(pdf.filePath)
    assert.deepEqual(result, { requeued: 1, failed: 0 })
  })

  test('les exports récents ou terminés ne sont pas touchés', async ({ assert }) => {
    const recentPending = await exportAged(PDF_EXPORT_STATUSES.PENDING, 1)
    const recentProcessing = await exportAged(PDF_EXPORT_STATUSES.PROCESSING, 1)
    const oldCompleted = await exportAged(PDF_EXPORT_STATUSES.COMPLETED, 600)
    const oldFailed = await exportAged(PDF_EXPORT_STATUSES.FAILED, 600)

    const result = await service.recover()

    assert.deepEqual(result, { requeued: 0, failed: 0 })
    const statuses = await PdfExport.query()
      .whereIn('id', [recentPending.id, recentProcessing.id, oldCompleted.id, oldFailed.id])
      .orderBy('id')
    assert.deepEqual(
      statuses.map((row) => row.status),
      [
        PDF_EXPORT_STATUSES.PENDING,
        PDF_EXPORT_STATUSES.PROCESSING,
        PDF_EXPORT_STATUSES.COMPLETED,
        PDF_EXPORT_STATUSES.FAILED,
      ]
    )
  })

  test('le seuil est paramétrable', async ({ assert }) => {
    const pdf = await exportAged(PDF_EXPORT_STATUSES.PROCESSING, 3)

    assert.deepEqual(await service.recover(DateTime.now(), 5), { requeued: 0, failed: 0 })
    assert.deepEqual(await service.recover(DateTime.now(), 2), { requeued: 0, failed: 1 })
    await pdf.refresh()
    assert.equal(pdf.status, PDF_EXPORT_STATUSES.FAILED)
  })

  test('bus temps réel en panne : le balayage traite quand même tous les exports', async ({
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
    const first = await exportAged(PDF_EXPORT_STATUSES.PROCESSING, PDF_EXPORT_STALE_MINUTES + 5)
    const second = await exportAged(PDF_EXPORT_STATUSES.PROCESSING, PDF_EXPORT_STALE_MINUTES + 5)
    const pending = await exportAged(PDF_EXPORT_STATUSES.PENDING, PDF_EXPORT_STALE_MINUTES + 5)

    const result = await service.recover()

    assert.deepEqual(result, { requeued: 1, failed: 2 })
    await Promise.all([first.refresh(), second.refresh(), pending.refresh()])
    assert.equal(first.status, PDF_EXPORT_STATUSES.FAILED)
    assert.equal(second.status, PDF_EXPORT_STATUSES.FAILED)
    assert.equal(pending.status, PDF_EXPORT_STATUSES.COMPLETED)
  })

  test('mise en file impossible : signalée, horodatage rendu, export suivant traité', async ({
    assert,
    cleanup,
  }) => {
    const failing = await exportAged(PDF_EXPORT_STATUSES.PENDING, PDF_EXPORT_STALE_MINUTES + 5)
    const next = await exportAged(PDF_EXPORT_STATUSES.PENDING, PDF_EXPORT_STALE_MINUTES + 5)
    const stored = await PdfExport.findOrFail(failing.id)
    const before = stored.updatedAt.toMillis()

    const originalDispatch = GenerateEmployeeSynthesisPdf.dispatch
    let calls = 0
    GenerateEmployeeSynthesisPdf.dispatch = function (this: any, payload: any) {
      calls++
      if (payload.pdfExportId === failing.id) throw new Error('queue indisponible')
      return originalDispatch.call(this, payload)
    } as typeof originalDispatch
    const reports: Array<{ error: unknown; context: ErrorContext }> = []
    const previous = setErrorReporter({
      capture: (error, context) => reports.push({ error, context }),
    })
    cleanup(() => {
      GenerateEmployeeSynthesisPdf.dispatch = originalDispatch
      setErrorReporter(previous)
    })

    const result = await service.recover()

    assert.equal(calls, 2)
    assert.deepEqual(result, { requeued: 1, failed: 0 })
    await Promise.all([failing.refresh(), next.refresh()])
    assert.equal(failing.status, PDF_EXPORT_STATUSES.PENDING)
    assert.equal(failing.updatedAt.toMillis(), before, 'repris dès le prochain balayage')
    assert.equal(next.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.deepEqual(
      reports.map((r) => r.context.extra),
      [{ pdfExportId: failing.id }]
    )
  })
})
