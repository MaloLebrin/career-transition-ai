import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import type Employee from '#models/employee'
import EmployeeSynthesis, { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import Notification from '#models/notification'
import PdfExport from '#models/pdf_export'
import type User from '#models/user'
import { EmployeeSynthesisPdfService } from '#services/employee_synthesis_pdf_service'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import type { LatestPdfJob } from '#shared/types/pdf_export/latest_job'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
} from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { truncateDb } from '#tests/utils/db'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'

/**
 * Export PDF de la synthèse (#222) : téléchargeable par le candidat aux mêmes
 * conditions que l'affichage, régénérable dès que le contenu a changé, un seul
 * export à la fois. La queue est synchrone en test : un export demandé est
 * terminé à la réponse.
 */
const { DRAFT, SHARED } = EMPLOYEE_SYNTHESIS_SHARE_STATUSES
const CANDIDATE_URL = '/dashboard/candidat/synthesis'
const advisorUrl = (employee: Employee) =>
  `/dashboard/conseiller/employees/${employee.id}/synthesis`
const fileUrl = (id: number) => `/dashboard/pdf-exports/${id}/download`

function synthesisFor(employee: Employee, shareStatus: string = SHARED) {
  return EmployeeSynthesisFactory.merge({
    organizationId: employee.organizationId,
    employeeId: employee.id,
    shareStatus: shareStatus as EmployeeSynthesis['shareStatus'],
    expertCommentsShared: 'Commentaire initial',
    executiveSummaryOverride: null,
  }).create()
}

async function cabinet() {
  const organization = await createOrganization()
  const advisor = await createAdvisor(organization)
  const admin = await createAdmin(organization)
  const { user, employee } = await createCandidate({ organization, advisor })
  const row = await synthesisFor(employee)
  return { organization, advisor, admin, user, employee, row }
}

async function requestPdf(client: ApiClient, user: User, page = CANDIDATE_URL) {
  const response = await client
    .post(`${page}/pdf`)
    .loginAs(user)
    .header('referer', page)
    .redirects(0)
  response.assertFlashMessage('success', 'Génération PDF lancée.')
  return PdfExport.query().orderBy('id', 'desc').firstOrFail()
}

async function downloadStatus(client: ApiClient, user: User, id: number) {
  const response = await client.get(fileUrl(id)).loginAs(user).redirects(0)
  return response.status()
}

async function latestJob(client: ApiClient, user: User, page = CANDIDATE_URL) {
  const response = await client.get(page).loginAs(user).withInertia()
  return response.body().props.latestPdfJob as LatestPdfJob | null
}

function activeExport(employee: Employee, requester: User, status: PdfExport['status']) {
  return PdfExportFactory.merge({
    userId: requester.id,
    organizationId: employee.organizationId,
    employeeId: employee.id,
    status,
    filePath: null,
  }).create()
}

test.group('PDF de synthèse — téléchargement (#222)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('B2B, partage retiré : 404 au candidat, conseiller et admin gardent l’accès', async ({
    client,
    assert,
  }) => {
    const { advisor, admin, user, employee, row } = await cabinet()
    const byCandidate = await requestPdf(client, user)
    const byAdvisor = await requestPdf(client, advisor, advisorUrl(employee))
    for (const { id } of [byCandidate, byAdvisor]) {
      assert.equal(await downloadStatus(client, user, id), 200)
    }

    await client
      .post(`${advisorUrl(employee)}/unshare`)
      .loginAs(advisor)
      .redirects(0)
    await row.refresh()
    assert.equal(row.shareStatus, DRAFT)

    for (const { id } of [byCandidate, byAdvisor]) {
      assert.equal(await downloadStatus(client, user, id), 404)
      assert.equal(await downloadStatus(client, advisor, id), 200)
      assert.equal(await downloadStatus(client, admin, id), 200)
    }

    // Partagée de nouveau : le même fichier redevient lisible.
    await row.merge({ shareStatus: SHARED }).save()
    assert.equal(await downloadStatus(client, user, byCandidate.id), 200)
  })

  test('autre organisation : 404 pour le conseiller, l’admin et le candidat', async ({
    client,
    assert,
  }) => {
    const { user } = await cabinet()
    const other = await cabinet()
    const mine = await requestPdf(client, user)

    for (const intruder of [other.advisor, other.admin, other.user]) {
      assert.equal(await downloadStatus(client, intruder, mine.id), 404)
    }
  })

  test('particulier payé sans expert : PDF lisible sans partage', async ({ client, assert }) => {
    const { user } = await createB2cCandidate({ paid: true })

    const pdfExport = await requestPdf(client, user)

    assert.equal(await downloadStatus(client, user, pdfExport.id), 200)
    const job = await latestJob(client, user)
    assert.equal(job?.downloadUrl, fileUrl(pdfExport.id))
    assert.isFalse(job?.outdated)
  })

  test('particulier payé avec expert : son PDF reste lisible avant, pendant et après le partage', async ({
    client,
    assert,
  }) => {
    const expert = await createInHouseExpert()
    const { user, employee } = await createB2cCandidate({ paid: true, expert })
    const row = await synthesisFor(employee, DRAFT)
    const withoutTexts = await requestPdf(client, user)
    assert.equal(await downloadStatus(client, user, withoutTexts.id), 200)

    await row.merge({ shareStatus: SHARED }).save()
    const shared = await latestJob(client, user)
    assert.equal(shared?.downloadUrl, fileUrl(withoutTexts.id))
    assert.isTrue(shared?.outdated)
    const withTexts = await requestPdf(client, user)
    assert.equal(await downloadStatus(client, user, withTexts.id), 200)

    await row.merge({ shareStatus: DRAFT }).save()
    assert.equal(await downloadStatus(client, user, withTexts.id), 404)
    assert.equal(await downloadStatus(client, expert, withTexts.id), 200)
    // Son PDF sans les textes de l'expert, lui, est de nouveau proposé et à jour.
    assert.equal(await downloadStatus(client, user, withoutTexts.id), 200)
    const unshared = await latestJob(client, user)
    assert.equal(unshared?.downloadUrl, fileUrl(withoutTexts.id))
    assert.isFalse(unshared?.outdated)
  })
})

test.group('PDF de synthèse — régénération (#222)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('proposée au candidat et au conseiller quand commentaires, résumé, résultat ou analyse changent', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee, row } = await cabinet()
    const result = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      qualitativeAnalysis: null,
    }).create()
    const changes: Array<[string, () => Promise<unknown>]> = [
      ['commentaires', () => row.merge({ expertCommentsShared: 'Commentaire revu' }).save()],
      ['résumé', () => row.merge({ executiveSummaryOverride: 'Résumé revu' }).save()],
      ['analyse', () => result.merge({ qualitativeAnalysis: 'Analyse' }).save()],
      [
        'nouveau résultat',
        () =>
          ExerciseResultFactory.merge({
            employeeId: employee.id,
            type: EXERCICE_RESULTS_TYPES.DISC,
          }).create(),
      ],
    ]

    for (const [label, change] of changes) {
      const pdfExport = await requestPdf(client, user)
      const viewers: Array<[User, string]> = [
        [user, CANDIDATE_URL],
        [advisor, advisorUrl(employee)],
      ]
      for (const [viewer, page] of viewers) {
        const before = await latestJob(client, viewer, page)
        assert.isFalse(before?.outdated, `${label} : à jour avant le changement`)
      }
      await change()
      for (const [viewer, page] of viewers) {
        const after = await latestJob(client, viewer, page)
        assert.isTrue(after?.outdated, `${label} : périmé après le changement`)
        // L'ancien fichier reste proposé.
        assert.equal(after?.downloadUrl, fileUrl(pdfExport.id))
      }
    }
  })

  test('les notes internes et le partage seuls ne rendent pas le PDF périmé', async ({
    client,
    assert,
  }) => {
    const { advisor, employee, row } = await cabinet()
    await requestPdf(client, advisor, advisorUrl(employee))

    await row.merge({ expertNotesInternal: 'Note interne', shareStatus: DRAFT }).save()

    const job = await latestJob(client, advisor, advisorUrl(employee))
    assert.isFalse(job?.outdated)
  })

  test('PDF antérieur au suivi du contenu : régénération proposée, fichier conservé', async ({
    client,
    assert,
  }) => {
    const { user } = await cabinet()
    const pdfExport = await requestPdf(client, user)
    await pdfExport.merge({ contentFingerprint: null }).save()

    const job = await latestJob(client, user)

    assert.isTrue(job?.outdated)
    assert.equal(job?.downloadUrl, fileUrl(pdfExport.id))
  })

  test('l’ancien fichier reste téléchargeable pendant la génération et après un échec', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await cabinet()
    const previous = await requestPdf(client, user)

    for (const status of [
      PDF_EXPORT_STATUSES.PENDING,
      PDF_EXPORT_STATUSES.PROCESSING,
      PDF_EXPORT_STATUSES.FAILED,
    ]) {
      const current = await activeExport(employee, user, status)
      const job = await latestJob(client, user)
      assert.equal(job?.id, current.id)
      assert.equal(job?.status, status)
      assert.equal(job?.downloadUrl, fileUrl(previous.id))
      assert.equal(await downloadStatus(client, user, previous.id), 200)
      await current.delete()
    }
  })

  test('un export déjà en cours refuse toute autre demande et toute relance (409)', async ({
    client,
    assert,
  }) => {
    const { advisor, user, employee } = await cabinet()
    const failed = await activeExport(employee, advisor, PDF_EXPORT_STATUSES.FAILED)
    await activeExport(employee, user, PDF_EXPORT_STATUSES.PROCESSING)
    const targets: Array<[User, string]> = [
      [user, `${CANDIDATE_URL}/pdf`],
      [advisor, `${advisorUrl(employee)}/pdf`],
      [advisor, `${advisorUrl(employee)}/pdf/${failed.id}/retry`],
    ]

    for (const [actor, url] of targets) {
      const response = await client.post(url).loginAs(actor).redirects(0)
      response.assertStatus(409)
    }

    await failed.refresh()
    assert.equal(failed.status, PDF_EXPORT_STATUSES.FAILED)
    assert.lengthOf(await PdfExport.all(), 2)
  })

  test('partage retiré pendant la génération : pas de « PDF prêt » au candidat', async ({
    client,
    assert,
    cleanup,
  }) => {
    const { advisor, user, employee } = await cabinet()
    const original = EmployeeSynthesisPdfService.prototype.generateShareablePdf
    cleanup(() => {
      EmployeeSynthesisPdfService.prototype.generateShareablePdf = original
    })
    EmployeeSynthesisPdfService.prototype.generateShareablePdf = async function (input) {
      await new EmployeeSynthesisService().unshare(employee)
      return original.call(this, input)
    }

    const pdfExport = await requestPdf(client, user)

    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.equal(await downloadStatus(client, user, pdfExport.id), 404)
    const notified = await Notification.query().where(
      'type',
      NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED
    )
    assert.deepEqual(
      notified.map(({ userId }) => userId),
      [advisor.id]
    )
  })
})
