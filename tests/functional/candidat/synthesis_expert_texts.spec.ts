import { test } from '@japa/runner'
import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import type Employee from '#models/employee'
import EmployeeSynthesis, {
  EMPLOYEE_SYNTHESIS_SHARE_STATUSES,
  type EmployeeSynthesisShareStatus,
} from '#models/employee_synthesis'
import PdfExport from '#models/pdf_export'
import type User from '#models/user'
import { EmployeeSynthesisPdfService } from '#services/employee_synthesis_pdf_service'
import type { CandidateSynthesisPayload } from '#services/employee_synthesis_service'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import type { LatestPdfJob } from '#shared/types/pdf_export/latest_job'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
} from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import type { ApiClient } from '@japa/api-client'
import { DateTime } from 'luxon'

/**
 * Textes de l'expert (`expertCommentsShared`, `executiveSummaryOverride`) : un
 * particulier qui a réglé le forfait ouvre sa synthèse sans partage, mais ne
 * reçoit ces deux textes, dans la page comme dans le PDF, qu'une fois la
 * synthèse partagée. En B2B, la page et le PDF suivent ensemble le partage (#222).
 */

const { DRAFT, SHARED } = EMPLOYEE_SYNTHESIS_SHARE_STATUSES
const URL = '/dashboard/candidat/synthesis'
const PAGE = 'dashboard/candidat/Synthesis'
const COMMENT = 'repere-commentaire-expert'
const SUMMARY = 'repere-resume-expert'

function synthesisFor(employee: Employee, shareStatus: EmployeeSynthesisShareStatus) {
  return EmployeeSynthesisFactory.merge({
    organizationId: employee.organizationId,
    employeeId: employee.id,
    shareStatus,
    sharedAt: shareStatus === SHARED ? DateTime.now() : null,
    expertCommentsShared: COMMENT,
    executiveSummaryOverride: SUMMARY,
  }).create()
}

async function setShareStatus(row: EmployeeSynthesis, shareStatus: EmployeeSynthesisShareStatus) {
  row.merge({ shareStatus, sharedAt: shareStatus === SHARED ? DateTime.now() : null })
  await row.save()
}

async function paidCandidate() {
  const expert = await createInHouseExpert()
  return { expert, ...(await createB2cCandidate({ paid: true, expert })) }
}

test.group('Synthèse candidat — textes de l’expert : page', (group) => {
  group.each.setup(() => truncateDb())

  test('B2C payé, brouillon : synthèse ouverte, textes à null', async ({ client, assert }) => {
    const { user, employee } = await paidCandidate()
    await synthesisFor(employee, DRAFT)

    const response = await client.get(URL).loginAs(user).withInertia()

    const props = assertPage(assert, response, PAGE)
    assert.isTrue(props.shared)
    assert.deepEqual(props.synthesis, {
      shareStatus: DRAFT,
      sharedAt: null,
      expertCommentsShared: null,
      executiveSummaryOverride: null,
    })
    assert.deepEqual(props.employee, { name: employee.name, currentRole: employee.currentRole })
    assert.notInclude(JSON.stringify(props), COMMENT)
    assert.notInclude(JSON.stringify(props), SUMMARY)
  })

  test('B2C payé et B2B, synthèse partagée : les deux textes sont envoyés', async ({
    client,
    assert,
  }) => {
    for (const { user, employee } of [await paidCandidate(), await createCandidate()]) {
      await synthesisFor(employee, SHARED)

      const response = await client.get(URL).loginAs(user).withInertia()

      const props = assertPage(assert, response, PAGE)
      const synthesis = props.synthesis as Record<string, unknown>
      assert.equal(synthesis.expertCommentsShared, COMMENT)
      assert.equal(synthesis.executiveSummaryOverride, SUMMARY)
    }
  })
})

test.group('Synthèse candidat — textes de l’expert : PDF', (group) => {
  /** Contenu remis au générateur de PDF, dans l'ordre des exports. */
  let rendered: CandidateSynthesisPayload['synthesis'][]

  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    swapFakeCloudinary()
    rendered = []
    const original = EmployeeSynthesisPdfService.prototype.generateShareablePdf
    EmployeeSynthesisPdfService.prototype.generateShareablePdf = async function (input) {
      rendered.push(input.payload.synthesis)
      return original.call(this, input)
    }
    return () => {
      EmployeeSynthesisPdfService.prototype.generateShareablePdf = original
      restoreCloudinary()
    }
  })

  async function requestPdf(client: ApiClient, user: User, url = `${URL}/pdf`) {
    const response = await client.post(url).loginAs(user).header('referer', URL).redirects(0)
    response.assertFlashMessage('success', 'Génération PDF lancée.')
    const pdfExport = await PdfExport.query().orderBy('id', 'desc').firstOrFail()
    if (pdfExport.status !== PDF_EXPORT_STATUSES.COMPLETED) throw new Error('export non terminé')
    return pdfExport
  }

  function download(client: ApiClient, user: User, pdfExport: PdfExport) {
    return client.get(`/dashboard/pdf-exports/${pdfExport.id}/download`).loginAs(user).redirects(0)
  }

  async function latestPdfJob(client: ApiClient, user: User) {
    const response = await client.get(URL).loginAs(user).withInertia()
    return response.body().props.latestPdfJob as LatestPdfJob | null
  }

  async function latestPdfJobId(client: ApiClient, user: User) {
    const job = await latestPdfJob(client, user)
    return job?.id ?? null
  }

  test('B2C payé, brouillon : PDF généré et téléchargeable, sans les textes', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await paidCandidate()
    await synthesisFor(employee, DRAFT)

    const pdfExport = await requestPdf(client, user)

    assert.isNull(rendered[0].expertCommentsShared)
    assert.isNull(rendered[0].executiveSummaryOverride)
    const file = await download(client, user, pdfExport)
    file.assertStatus(200)
    assert.equal(await latestPdfJobId(client, user), pdfExport.id)
  })

  test('B2C payé, synthèse partagée ensuite : un nouveau PDF est proposé, avec les textes', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await paidCandidate()
    const row = await synthesisFor(employee, DRAFT)
    const withoutTexts = await requestPdf(client, user)
    await setShareStatus(row, SHARED)

    // L'ancien PDF reste téléchargeable, signalé comme périmé (#222).
    const job = await latestPdfJob(client, user)
    assert.equal(job?.id, withoutTexts.id)
    assert.isTrue(job?.outdated)
    const pdfExport = await requestPdf(client, user)

    assert.equal(rendered[1].expertCommentsShared, COMMENT)
    assert.equal(rendered[1].executiveSummaryOverride, SUMMARY)
    assert.equal(await latestPdfJobId(client, user), pdfExport.id)
    const file = await download(client, user, pdfExport)
    file.assertStatus(200)
  })

  test('B2C payé, partage retiré : les PDF qui contiennent les textes sont introuvables (404)', async ({
    client,
    assert,
  }) => {
    const { user, employee, expert } = await paidCandidate()
    const row = await synthesisFor(employee, SHARED)
    const byTeam = await requestPdf(
      client,
      expert,
      `/dashboard/conseiller/employees/${employee.id}/synthesis/pdf`
    )
    const byCandidate = await requestPdf(client, user)
    for (const pdfExport of [byTeam, byCandidate]) {
      const file = await download(client, user, pdfExport)
      file.assertStatus(200)
    }

    await setShareStatus(row, DRAFT)

    for (const pdfExport of [byTeam, byCandidate]) {
      const candidateFile = await download(client, user, pdfExport)
      candidateFile.assertStatus(404)
      // L'équipe garde l'accès à ses exports.
      const teamFile = await download(client, expert, pdfExport)
      teamFile.assertStatus(200)
    }
    assert.isNull(await latestPdfJobId(client, user))
  })

  test('B2B : textes dans le PDF partagé, 404 au candidat après retrait du partage (#222)', async ({
    client,
    assert,
  }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    const row = await synthesisFor(employee, SHARED)

    const pdfExport = await requestPdf(client, user)
    assert.equal(rendered[0].expertCommentsShared, COMMENT)
    assert.equal(rendered[0].executiveSummaryOverride, SUMMARY)

    await setShareStatus(row, DRAFT)
    const file = await download(client, user, pdfExport)
    file.assertStatus(404)
    const teamFile = await download(client, advisor, pdfExport)
    teamFile.assertStatus(200)
  })
})
