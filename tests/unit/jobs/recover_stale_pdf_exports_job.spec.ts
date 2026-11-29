import RecoverStalePdfExportsJob from '#jobs/recover_stale_pdf_exports_job'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import { PDF_EXPORT_FAILED_MESSAGE, PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { createAdvisor, createEmployeeFor } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('RecoverStalePdfExportsJob (#174)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('balaye les exports PROCESSING plus anciens que le seuil', async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const pdf = await PdfExportFactory.merge({
      userId: advisor.id,
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.PROCESSING,
    }).create()
    const longAgo = DateTime.now().minus({ hours: 2 }).toSQL()
    await db
      .from('pdf_exports')
      .where('id', pdf.id)
      .update({ started_at: longAgo, updated_at: longAgo })

    await RecoverStalePdfExportsJob.dispatch({ staleMinutes: 30 }).toQueue('pdfs')

    await pdf.refresh()
    assert.equal(pdf.status, PDF_EXPORT_STATUSES.FAILED)
    assert.equal(pdf.errorMessage, PDF_EXPORT_FAILED_MESSAGE)
  })
})
