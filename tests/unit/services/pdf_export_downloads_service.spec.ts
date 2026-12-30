import app from '@adonisjs/core/services/app'
import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import { PdfExportNotFoundError, PdfExportNotReadyError } from '#exceptions/pdf_export_errors'
import type Employee from '#models/employee'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import PdfExport from '#models/pdf_export'
import type User from '#models/user'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { PdfExportDownloadsService } from '#services/pdf_export_downloads_service'
import { pdfExportKey, storePdf } from '#services/pdf_storage_service'
import { PDF_EXPORT_STATUSES, type PdfExportStatus } from '#shared/constants/pdf_export'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
  createUser,
} from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import type { Readable } from 'node:stream'

const service = await app.container.make(PdfExportDownloadsService)

async function drain(stream: Readable): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks).toString()
}

/** Export du candidat `employee`, demandé par `requester` ; PDF déposé s'il est terminé. */
async function exportOf(
  employee: Employee,
  requester: User,
  status: PdfExportStatus = PDF_EXPORT_STATUSES.COMPLETED
) {
  const pdfExport = await PdfExportFactory.merge({
    userId: requester.id,
    organizationId: employee.organizationId,
    employeeId: employee.id,
    status,
    filePath: null,
    fileName: 'Synthèse_Élise.pdf',
    mimeType: 'application/pdf',
  }).create()
  if (status === PDF_EXPORT_STATUSES.COMPLETED) {
    const key = pdfExportKey(employee.organizationId, pdfExport.id)
    await storePdf(key, new TextEncoder().encode('%PDF-1.4 fake'))
    pdfExport.filePath = key
    await pdfExport.save()
  }
  return pdfExport
}

async function shareSynthesis(employee: Employee) {
  await EmployeeSynthesisFactory.merge({
    organizationId: employee.organizationId,
    employeeId: employee.id,
    shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
  }).create()
}

test.group('PdfExportDownloadsService.findFor — portée', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('conseiller et expert lisent les exports de leurs candidats, l’admin tous (#230)', async ({
    assert,
  }) => {
    const org = await createOrganization()
    const admin = await createAdmin(org)
    const advisor = await createAdvisor(org)
    const expert = await createUser(USERS_ROLES.EXPERT, org)

    for (const [owner, colleague] of [
      [advisor, expert],
      [expert, advisor],
    ]) {
      const { employee } = await createCandidate({ organization: org, advisor: owner })
      // Demandé par le collègue : seule l'assignation de la fiche compte.
      const pdfExport = await exportOf(employee, colleague)

      for (const user of [owner, admin]) {
        const found = await service.findFor(user, pdfExport.id)
        assert.equal(found.id, pdfExport.id, user.role)
      }
      await assert.rejects(
        () => service.findFor(colleague, pdfExport.id),
        PdfExportNotFoundError as any
      )
    }
  })

  /** Régression #63 : un export d'une autre organisation renvoyait 403 (existence révélée). */
  test('export d’une autre organisation : introuvable (404), pas interdit', async ({ assert }) => {
    const org = await createOrganization()
    const owner = await createAdvisor(org)
    const { employee } = await createCandidate({ organization: org })
    const pdfExport = await exportOf(employee, owner)

    for (const intruder of [
      await createAdmin(),
      await createAdvisor(),
      await createUser(USERS_ROLES.EXPERT),
    ]) {
      await assert.rejects(
        () => service.findFor(intruder, pdfExport.id),
        PdfExportNotFoundError as any
      )
    }
  })

  test('super admin : tous les exports', async ({ assert }) => {
    const org = await createOrganization()
    const advisor = await createAdvisor(org)
    const { employee } = await createCandidate({ organization: org })
    const pdfExport = await exportOf(employee, advisor)

    const found = await service.findFor(await createSuperAdmin(), pdfExport.id)

    assert.equal(found.id, pdfExport.id)
  })

  test('candidat : ses exports et ceux de sa fiche, jamais ceux d’un autre candidat', async ({
    assert,
  }) => {
    const org = await createOrganization()
    const advisor = await createAdvisor(org)
    const me = await createCandidate({ organization: org })
    const other = await createCandidate({ organization: org })
    await shareSynthesis(me.employee)
    await shareSynthesis(other.employee)

    const requestedByMe = await exportOf(me.employee, me.user)
    const byAdvisorForMe = await exportOf(me.employee, advisor)
    const forOther = await exportOf(other.employee, advisor)

    const ownRequest = await service.findFor(me.user, requestedByMe.id)
    const forMyFile = await service.findFor(me.user, byAdvisorForMe.id)

    assert.equal(ownRequest.id, requestedByMe.id)
    assert.equal(forMyFile.id, byAdvisorForMe.id)
    await assert.rejects(() => service.findFor(me.user, forOther.id), PdfExportNotFoundError as any)
  })

  test('export inexistant : 404', async ({ assert }) => {
    await assert.rejects(
      async () => service.findFor(await createAdmin(), 999_999),
      PdfExportNotFoundError as any
    )
  })
})

test.group('PdfExportDownloadsService.open — fichier', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('relaie le PDF avec son nom et son type', async ({ assert }) => {
    const org = await createOrganization()
    const advisor = await createAdvisor(org)
    const { employee } = await createCandidate({ organization: org, advisor })
    const pdfExport = await exportOf(employee, advisor)

    const file = await service.open(advisor, pdfExport.id)

    assert.equal(await drain(file.stream), '%PDF-1.4 fake')
    assert.equal(file.fileName, 'Synthèse_Élise.pdf')
    assert.equal(file.mimeType, 'application/pdf')
  })

  test('export pas encore terminé : 409, après le contrôle d’accès', async ({ assert }) => {
    const org = await createOrganization()
    const advisor = await createAdvisor(org)
    const { employee } = await createCandidate({ organization: org, advisor })

    for (const status of [PDF_EXPORT_STATUSES.PENDING, PDF_EXPORT_STATUSES.FAILED]) {
      const pdfExport = await exportOf(employee, advisor, status)
      await assert.rejects(() => service.open(advisor, pdfExport.id), PdfExportNotReadyError as any)
      // Hors organisation, le statut n'est jamais révélé : 404.
      await assert.rejects(
        async () => service.open(await createAdmin(), pdfExport.id),
        PdfExportNotFoundError as any
      )
    }
  })

  test('fichier absent du stockage ou chemin hors préfixe : 404', async ({ assert }) => {
    const org = await createOrganization()
    const advisor = await createAdvisor(org)
    const { employee } = await createCandidate({ organization: org, advisor })

    for (const filePath of [null, 'exports/inconnu.pdf', '/tmp/ancien_chemin.pdf']) {
      const pdfExport = await exportOf(employee, advisor, PDF_EXPORT_STATUSES.PENDING)
      pdfExport.merge({ status: PDF_EXPORT_STATUSES.COMPLETED, filePath })
      await pdfExport.save()

      await assert.rejects(() => service.open(advisor, pdfExport.id), PdfExportNotFoundError as any)
    }
  })
})

test.group('PdfExportDownloadsService — forfait des particuliers (#101)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('B2C non payé : son propre export est introuvable (404), comme pour un étranger', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate()
    const pdfExport = await exportOf(employee, user)

    await assert.rejects(() => service.findFor(user, pdfExport.id), PdfExportNotFoundError)
    await assert.rejects(() => service.open(user, pdfExport.id), PdfExportNotFoundError)
  })

  test('B2C payé : export lisible', async ({ assert }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    const pdfExport = await exportOf(employee, user)

    const found = await service.findFor(user, pdfExport.id)
    assert.equal(found.id, pdfExport.id)
    const download = await service.open(user, pdfExport.id)
    assert.equal(await drain(download.stream), '%PDF-1.4 fake')
  })

  test('B2C payé, brouillon : un export au contenu inconnu (valeur par défaut) est introuvable', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    const created = await PdfExport.create({
      userId: user.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.COMPLETED,
    })
    await created.refresh()
    assert.isTrue(created.containsExpertTexts)
    await assert.rejects(() => service.findFor(user, created.id), PdfExportNotFoundError)

    await EmployeeSynthesisFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    }).create()
    const found = await service.findFor(user, created.id)
    assert.equal(found.id, created.id)
  })

  test('B2B : lisible sans paiement tant que la synthèse est partagée, 404 sinon (#222)', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const { user, employee } = await createCandidate({
      organization: await advisor.related('organization').query().firstOrFail(),
      advisor,
    })
    const pdfExport = await exportOf(employee, user)
    await assert.rejects(() => service.findFor(user, pdfExport.id), PdfExportNotFoundError)

    await shareSynthesis(employee)
    const found = await service.findFor(user, pdfExport.id)
    assert.equal(found.id, pdfExport.id)

    await new EmployeeSynthesisService().unshare(employee)
    await assert.rejects(() => service.findFor(user, pdfExport.id), PdfExportNotFoundError)
    await assert.rejects(() => service.open(user, pdfExport.id), PdfExportNotFoundError)
    const forAdvisor = await service.findFor(advisor, pdfExport.id)
    assert.equal(forAdvisor.id, pdfExport.id)
  })
})

test.group('PdfExportDownloadsService.findFor — équipe plateforme (#167)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('un expert ne lit que les exports de ses particuliers assignés', async ({ assert }) => {
    const expertA = await createInHouseExpert()
    const expertB = await createInHouseExpert()
    const mine = await createB2cCandidate({ expert: expertA, paid: true })
    const other = await createB2cCandidate({ expert: expertB, paid: true })
    const own = await exportOf(mine.employee, expertA)
    const foreign = await exportOf(other.employee, expertB)

    const found = await service.findFor(expertA, own.id)
    assert.equal(found.id, own.id)
    await assert.rejects(() => service.findFor(expertA, foreign.id), PdfExportNotFoundError)
  })

  test('l’export demandé par l’expert est introuvable une fois le particulier réassigné', async ({
    assert,
  }) => {
    const expertA = await createInHouseExpert()
    const expertB = await createInHouseExpert()
    const { employee } = await createB2cCandidate({ expert: expertA, paid: true })
    const pdfExport = await exportOf(employee, expertA)

    employee.advisorId = expertB.id
    await employee.save()

    await assert.rejects(() => service.findFor(expertA, pdfExport.id), PdfExportNotFoundError)
    const found = await service.findFor(expertB, pdfExport.id)
    assert.equal(found.id, pdfExport.id)
  })

  test('l’admin de la plateforme garde la vue d’ensemble', async ({ assert }) => {
    const expert = await createInHouseExpert()
    const admin = await createAdmin(await createPlatformOrganization())
    const { employee } = await createB2cCandidate({ expert, paid: true })
    const pdfExport = await exportOf(employee, expert)

    const found = await service.findFor(admin, pdfExport.id)
    assert.equal(found.id, pdfExport.id)
  })
})
