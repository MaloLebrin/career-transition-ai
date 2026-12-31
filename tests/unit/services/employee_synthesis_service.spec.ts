import type { CandidateSynthesisPayload } from '#shared/types/employee_synthesis/payload'
import { DateTime } from 'luxon'
import { makeEntitlements } from '#tests/support/entitlements'
import Employee from '#models/employee'
import EmployeeSynthesis, { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import Organization from '#models/organization'
import PdfExport from '#models/pdf_export'
import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { EntitlementsService } from '#services/entitlements_service'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import {
  PdfExportInProgressError,
  PdfExportNotFailedError,
  PdfExportNotFoundError,
} from '#exceptions/pdf_export_errors'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createEmployeeFor,
} from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

test.group('EmployeeSynthesisService', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('buildForCandidate never exposes internal notes', async ({ assert }) => {
    const service = new EmployeeSynthesisService()
    const org = await Organization.create({
      name: 'Synth Org',
      slug: `synth-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'Candidate',
      email: 'candidate@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: null,
      advisorNotes: 'NOTES EQUIPE',
      status: 'active',
      onboarded: true,
    })

    await EmployeeSynthesis.create({
      organizationId: org.id,
      employeeId: employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
      sharedAt: null,
      sharedByUserId: null,
      expertCommentsShared: 'Visible',
      expertNotesInternal: 'SECRET',
      executiveSummaryOverride: null,
    })

    const payload = await service.buildForCandidate({
      organizationId: org.id,
      employeeId: employee.id,
    })

    assert.equal(payload.synthesis.expertCommentsShared, 'Visible')
    assert.notProperty(payload.synthesis, 'expertNotesInternal')
    assert.notProperty(payload.employee, 'advisorNotes')

    // Garde de type : le payload d'équipe est refusé là où celui du candidat est attendu.
    const advisorPayload = await service.buildForAdvisor({
      organizationId: org.id,
      employeeId: employee.id,
    })
    assert.equal(advisorPayload.employee.advisorNotes, 'NOTES EQUIPE')
    assert.equal(advisorPayload.synthesis.expertNotesInternal, 'SECRET')
    // @ts-expect-error — `advisorNotes` est réservé à l'équipe
    const candidateEmployee: CandidateSynthesisPayload['employee'] = advisorPayload.employee
    // @ts-expect-error — `expertNotesInternal` est réservé à l'équipe
    const candidateSynthesis: CandidateSynthesisPayload['synthesis'] = advisorPayload.synthesis
    assert.exists(candidateEmployee)
    assert.exists(candidateSynthesis)
  })
})

test.group('EmployeeSynthesisService — visibilité candidat et exports (#101)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  const service = new EmployeeSynthesisService()
  const entitlements = makeEntitlements()

  test('candidateCanView : B2B selon le partage, B2C selon le forfait', async ({ assert }) => {
    const b2b = await createCandidate()
    const b2bEntitlement = await entitlements.forEmployee(b2b.employee)
    assert.isFalse(service.candidateCanView(b2b.employee, null, b2bEntitlement))
    const draft = await EmployeeSynthesisFactory.merge({
      organizationId: b2b.employee.organizationId,
      employeeId: b2b.employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
    }).create()
    assert.isFalse(service.candidateCanView(b2b.employee, draft, b2bEntitlement))
    draft.shareStatus = EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED
    assert.isTrue(service.candidateCanView(b2b.employee, draft, b2bEntitlement))

    const unpaid = await createB2cCandidate()
    const shared = await EmployeeSynthesisFactory.merge({
      organizationId: unpaid.employee.organizationId,
      employeeId: unpaid.employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    }).create()
    assert.isFalse(
      service.candidateCanView(
        unpaid.employee,
        shared,
        await entitlements.forEmployee(unpaid.employee)
      )
    )

    const paid = await createB2cCandidate({ paid: true })
    assert.isTrue(
      service.candidateCanView(paid.employee, null, await entitlements.forEmployee(paid.employee))
    )
  })

  test('buildForCandidate : textes de l’expert masqués au particulier en brouillon, pas à l’équipe', async ({
    assert,
  }) => {
    const { employee } = await createB2cCandidate({ paid: true })
    const scope = { organizationId: employee.organizationId, employeeId: employee.id }
    const row = await EmployeeSynthesisFactory.merge({
      ...scope,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
      expertCommentsShared: 'Commentaire',
      executiveSummaryOverride: 'Résumé',
    }).create()

    const draft = await service.buildForCandidate(scope)
    assert.isNull(draft.synthesis.expertCommentsShared)
    assert.isNull(draft.synthesis.executiveSummaryOverride)
    const team = await service.buildForAdvisor(scope)
    assert.equal(team.synthesis.expertCommentsShared, 'Commentaire')
    assert.equal(team.synthesis.executiveSummaryOverride, 'Résumé')

    await row.merge({ shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED }).save()
    const shared = await service.buildForCandidate(scope)
    assert.equal(shared.synthesis.expertCommentsShared, 'Commentaire')
    assert.equal(shared.synthesis.executiveSummaryOverride, 'Résumé')
  })

  test('findLatestPdfExportForCandidate : écarte un PDF que le candidat ne pourrait pas ouvrir', async ({
    assert,
  }) => {
    const { DRAFT, SHARED } = EMPLOYEE_SYNTHESIS_SHARE_STATUSES
    const { COMPLETED, PENDING } = PDF_EXPORT_STATUSES
    const cases = [
      { b2c: true, shareStatus: DRAFT, contains: true, status: COMPLETED, offered: false },
      { b2c: true, shareStatus: DRAFT, contains: false, status: COMPLETED, offered: true },
      { b2c: true, shareStatus: DRAFT, contains: true, status: PENDING, offered: true },
      { b2c: true, shareStatus: SHARED, contains: true, status: COMPLETED, offered: true },
      { b2c: true, shareStatus: SHARED, contains: false, status: COMPLETED, offered: true },
      { b2c: false, shareStatus: SHARED, contains: true, status: COMPLETED, offered: true },
    ]
    for (const { b2c, shareStatus, contains, status, offered } of cases) {
      const { user, employee } = b2c
        ? await createB2cCandidate({ paid: true })
        : await createCandidate()
      const scope = { organizationId: employee.organizationId, employeeId: employee.id }
      const row = await service.getOrCreateRow(scope)
      await row.merge({ shareStatus, expertCommentsShared: 'Texte' }).save()
      const pdfExport = await PdfExportFactory.merge({
        ...scope,
        userId: user.id,
        status,
        containsExpertTexts: contains,
        filePath: status === COMPLETED ? 'exports/1/2.pdf' : null,
      }).create()

      const latest = await service.findLatestPdfExportForCandidate(user, employee, row, 'a')
      assert.equal(
        latest?.id ?? null,
        offered ? pdfExport.id : null,
        JSON.stringify({ b2c, shareStatus, contains, status })
      )
    }
  })

  test('findLatestPdfExport : périmé si l’empreinte diffère ou est inconnue, fichier précédent conservé (#222)', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    const base = {
      userId: user.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
    }
    const file = await PdfExportFactory.merge({
      ...base,
      status: PDF_EXPORT_STATUSES.COMPLETED,
      filePath: 'exports/1/2.pdf',
      contentFingerprint: 'a',
    }).create()
    const latest = (fingerprint: string) =>
      service.findLatestPdfExport({ userId: user.id }, employee.id, fingerprint)
    const upToDate = await latest('a')
    assert.isFalse(upToDate?.outdated)
    const changed = await latest('b')
    assert.isTrue(changed?.outdated)

    const pending = await PdfExportFactory.merge({
      ...base,
      status: PDF_EXPORT_STATUSES.PENDING,
      filePath: null,
    }).create()
    assert.deepEqual(await latest('b'), {
      id: pending.id,
      status: PDF_EXPORT_STATUSES.PENDING,
      downloadUrl: `/dashboard/pdf-exports/${file.id}/download`,
      outdated: true,
    })

    await pending.delete()
    await file.merge({ contentFingerprint: null }).save()
    const unknown = await latest('a')
    assert.isTrue(unknown?.outdated)
  })

  test('findTeamEmployee : fiche de l’équipe, 404 hors organisation (#174)', async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const found = await service.findTeamEmployee(advisor, employee.id)
    assert.equal(found.id, employee.id)

    const stranger = await createAdvisor()
    await assert.rejects(() => service.findTeamEmployee(stranger, employee.id))
  })

  test('getCandidateEmployee et findRow : fiche du connecté, ligne sans création', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    const found = await service.getCandidateEmployee(user)
    assert.equal(found.id, employee.id)
    const scope = { organizationId: employee.organizationId, employeeId: employee.id }
    assert.isNull(await service.findRow(scope))
    await service.getOrCreateRow(scope)
    assert.isNotNull(await service.findRow(scope))
    const advisor = await createAdvisor()
    await assert.rejects(() => service.getCandidateEmployee(advisor))
  })

  test('findLatestPdfExport : le plus récent dans la portée, lien seulement si terminé', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    const other = await createCandidate()
    // Même createdAt pour les deux exports : le plus récent se départage par id (CI instable sinon).
    const createdAt = DateTime.now()
    await PdfExportFactory.merge({
      userId: user.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.FAILED,
      createdAt,
    }).create()
    const latest = await PdfExportFactory.merge({
      userId: user.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.COMPLETED,
      filePath: 'exports/1/2.pdf',
      createdAt,
    }).create()
    await PdfExportFactory.merge({
      userId: other.user.id,
      organizationId: other.employee.organizationId,
      employeeId: other.employee.id,
      status: PDF_EXPORT_STATUSES.COMPLETED,
      filePath: 'exports/9/9.pdf',
    }).create()

    const byUser = await service.findLatestPdfExport({ userId: user.id }, employee.id, 'a')
    assert.equal(byUser?.id, latest.id)
    assert.equal(byUser?.downloadUrl, `/dashboard/pdf-exports/${latest.id}/download`)
    const byOrg = await service.findLatestPdfExport(
      { organizationId: employee.organizationId },
      employee.id,
      'a'
    )
    assert.equal(byOrg?.id, latest.id)
    assert.isNull(await service.findLatestPdfExport({ userId: other.user.id }, employee.id, 'a'))
    latest.status = PDF_EXPORT_STATUSES.PROCESSING
    await latest.save()
    const pending = await service.findLatestPdfExport({ userId: user.id }, employee.id, 'a')
    assert.isNull(pending?.downloadUrl)
  })

  test('requestPdfExport : crée l’export puis lance le job (queue sync)', async ({
    assert,
    cleanup,
  }) => {
    swapFakeCloudinary()
    cleanup(() => restoreCloudinary())
    const advisor = await createAdvisor()
    const { user, employee } = await createCandidate({ advisor })

    const created = await service.requestPdfExport({ user, employee, advisorUserId: advisor.id })

    const stored = await PdfExport.findOrFail(created.id)
    assert.equal(stored.userId, user.id)
    assert.equal(stored.advisorUserId, advisor.id)
    assert.equal(stored.status, PDF_EXPORT_STATUSES.COMPLETED)
  })
})

test.group('EmployeeSynthesisService — exports en échec (#72)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  const service = new EmployeeSynthesisService()

  async function failedExport() {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    await EmployeeSynthesisFactory.merge({
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    }).create()
    const pdf = await PdfExportFactory.merge({
      userId: advisor.id,
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.FAILED,
      errorMessage: 'Boom',
      filePath: null,
    }).create()
    return { advisor, employee, pdf }
  }

  test('retryFailedPdfExport : relance la même ligne (job sync en test) sans erreur', async ({
    assert,
  }) => {
    const { advisor, employee, pdf } = await failedExport()

    await service.retryFailedPdfExport(advisor, employee.id, pdf.id)

    await pdf.refresh()
    assert.equal(pdf.status, PDF_EXPORT_STATUSES.COMPLETED)
    assert.isNull(pdf.errorMessage)
  })

  test('retryFailedPdfExport et requestPdfExport : refusés tant qu’un export est en cours (#222)', async ({
    assert,
  }) => {
    const { advisor, employee, pdf } = await failedExport()
    await PdfExportFactory.merge({
      userId: advisor.id,
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.PENDING,
    }).create()

    await assert.rejects(
      () => service.retryFailedPdfExport(advisor, employee.id, pdf.id),
      PdfExportInProgressError
    )
    await assert.rejects(
      () => service.requestPdfExport({ user: advisor, employee, advisorUserId: advisor.id }),
      PdfExportInProgressError
    )
    await pdf.refresh()
    assert.equal(pdf.status, PDF_EXPORT_STATUSES.FAILED)
  })

  test('deleteFailedPdfExport : supprime la ligne', async ({ assert }) => {
    const { advisor, employee, pdf } = await failedExport()

    await service.deleteFailedPdfExport(advisor, employee.id, pdf.id)

    assert.isNull(await PdfExport.find(pdf.id))
  })

  test('refuse un export qui n’est pas en échec, inconnu ou d’un autre candidat', async ({
    assert,
  }) => {
    const { advisor, employee, pdf } = await failedExport()
    await pdf.merge({ status: PDF_EXPORT_STATUSES.COMPLETED }).save()
    const other = await createEmployeeFor(advisor)

    await assert.rejects(
      () => service.retryFailedPdfExport(advisor, employee.id, pdf.id),
      PdfExportNotFailedError
    )
    await assert.rejects(
      () => service.deleteFailedPdfExport(advisor, employee.id, pdf.id),
      PdfExportNotFailedError
    )
    await assert.rejects(
      () => service.deleteFailedPdfExport(advisor, employee.id, 999999),
      PdfExportNotFoundError
    )
    await assert.rejects(
      () => service.deleteFailedPdfExport(advisor, other.id, pdf.id),
      PdfExportNotFoundError
    )
    await assert.rejects(
      () => service.retryFailedPdfExport(advisor, 999999, pdf.id),
      PdfExportNotFoundError
    )
  })
})

test.group('EmployeeSynthesisService — saisie et partage du conseiller (#181)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const service = new EmployeeSynthesisService()

  test('updateAdvisorContent crée la ligne et enregistre les textes, absent → null', async ({
    assert,
  }) => {
    const employee = await createEmployeeFor(await createAdvisor())

    await service.updateAdvisorContent(employee, {
      expertNotesInternal: 'Interne',
      expertCommentsShared: 'Partagé',
    })

    const row = await service.findRow({
      organizationId: employee.organizationId,
      employeeId: employee.id,
    })
    assert.equal(row?.expertNotesInternal, 'Interne')
    assert.equal(row?.expertCommentsShared, 'Partagé')
    assert.isNull(row?.executiveSummaryOverride)
    assert.equal(row?.shareStatus, EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT)
  })

  test('updateAdvisorContent : un texte vide après trim est enregistré à null', async ({
    assert,
  }) => {
    const employee = await createEmployeeFor(await createAdvisor())

    await service.updateAdvisorContent(employee, {
      expertNotesInternal: '',
      expertCommentsShared: 'Visible',
      executiveSummaryOverride: '',
    })

    const row = await service.findRow({
      organizationId: employee.organizationId,
      employeeId: employee.id,
    })
    assert.isNull(row?.expertNotesInternal)
    assert.isNull(row?.executiveSummaryOverride)
    assert.equal(row?.expertCommentsShared, 'Visible')
  })

  test('getOrCreateRow relit la ligne existante au lieu d’en créer une seconde', async ({
    assert,
  }) => {
    const employee = await createEmployeeFor(await createAdvisor())
    const scope = { organizationId: employee.organizationId, employeeId: employee.id }

    const first = await service.getOrCreateRow(scope)
    const second = await service.getOrCreateRow(scope)

    assert.equal(second.id, first.id)
    assert.lengthOf(await EmployeeSynthesis.query().where('employeeId', employee.id), 1)
  })

  test('share rend true au premier partage seulement ; unshare repasse en brouillon', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const scope = { organizationId: employee.organizationId, employeeId: employee.id }

    assert.isTrue(await service.share(employee, advisor))
    assert.isFalse(await service.share(employee, advisor))
    const shared = await service.findRow(scope)
    assert.equal(shared?.shareStatus, EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED)
    assert.equal(shared?.sharedByUserId, advisor.id)
    assert.isNotNull(shared?.sharedAt)

    await service.unshare(employee)
    const draft = await service.findRow(scope)
    assert.equal(draft?.shareStatus, EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT)
    assert.isNull(draft?.sharedAt)
    assert.isNull(draft?.sharedByUserId)
  })
})
