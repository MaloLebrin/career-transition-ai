import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import { PdfExportInProgressError } from '#exceptions/pdf_export_errors'
import GenerateEmployeeSynthesisPdf from '#jobs/generate_employee_synthesis_pdf'
import PdfExport from '#models/pdf_export'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { createAdvisor, createCandidate, createOrganization } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Exports PDF simultanés d'un même candidat (#222) : un seul part. Le job est
 * neutralisé, l'export retenu reste donc en attente pendant la course.
 */
test.group('Concurrence — exports PDF de synthèse (#222)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    const original = GenerateEmployeeSynthesisPdf.dispatch
    GenerateEmployeeSynthesisPdf.dispatch = (() => ({
      toQueue: async () => undefined,
    })) as unknown as typeof original
    return () => {
      GenerateEmployeeSynthesisPdf.dispatch = original
    }
  })

  const service = new EmployeeSynthesisService()

  function assertOneAccepted(assert: any, results: PromiseSettledResult<unknown>[]) {
    const refused = results.filter((result) => result.status === 'rejected')
    assert.lengthOf(refused, results.length - 1)
    refused.map(({ reason }) => assert.instanceOf(reason, PdfExportInProgressError))
  }

  test('demandes du candidat et du conseiller : une seule acceptée', async ({ assert }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })

    const results = await Promise.allSettled(
      [user, advisor, user, advisor].map((requester) =>
        service.requestPdfExport({ user: requester, employee, advisorUserId: advisor.id })
      )
    )

    assertOneAccepted(assert, results)
    assert.lengthOf(await PdfExport.all(), 1)
  })

  test('relance et nouvelle demande : une seule acceptée', async ({ assert }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    const failed = await PdfExportFactory.merge({
      userId: advisor.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.FAILED,
    }).create()

    const results = await Promise.allSettled([
      service.retryFailedPdfExport(advisor, employee.id, failed.id),
      service.requestPdfExport({ user, employee, advisorUserId: advisor.id }),
    ])

    assertOneAccepted(assert, results)
    assert.lengthOf(await PdfExport.query().where('status', PDF_EXPORT_STATUSES.PENDING), 1)
  })
})
