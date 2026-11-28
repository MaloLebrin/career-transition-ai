import app from '@adonisjs/core/services/app'
import Employee from '#models/employee'
import PdfExport from '#models/pdf_export'
import { EmployeeSynthesisPdfService } from '#services/employee_synthesis_pdf_service'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { EntitlementsService } from '#services/entitlements_service'
import {
  broadcastPdfExportUpdatedToUsers,
  pdfExportRecipients,
} from '#services/pdf_export_events_service'
import { NotificationService } from '#services/notification_service'
import { reportError } from '#services/error_tracking_service'
import { PDF_MIME_TYPE, pdfExportKey, storePdf } from '#services/pdf_storage_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { PDF_EXPORT_FAILED_MESSAGE, PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import { DateTime } from 'luxon'

type GenerateEmployeeSynthesisPdfPayload = {
  pdfExportId: number
}

/** Motif consigné sur l'export quand le forfait d'un particulier n'ouvre plus les résultats (#101). */
export const RESULTS_LOCKED_MESSAGE =
  'Export annulé : l’accès aux résultats n’est plus ouvert (forfait non réglé ou remboursé).'

/** Nouveaux essais après un premier échec de génération. */
export const PDF_GENERATION_MAX_RETRIES = 2

/**
 * Prend l'export pour ce job (#174) : `UPDATE … SET status = 'processing'
 * WHERE id = ? AND status = 'pending'`. Renvoie `false` si l'export n'est plus
 * en attente — déjà terminé, en échec, supprimé, ou pris par un autre job (un
 * job rejoué ou remis en file par le balayage) : rien à faire.
 */
export async function claimPendingPdfExport(pdfExportId: number): Promise<boolean> {
  const now = DateTime.now()
  const claimed = await PdfExport.query()
    .where('id', pdfExportId)
    .where('status', PDF_EXPORT_STATUSES.PENDING)
    .update({
      status: PDF_EXPORT_STATUSES.PROCESSING,
      started_at: now.toSQL(),
      updated_at: now.toSQL(),
    })
  return Number(claimed[0] ?? 0) > 0
}

export default class GenerateEmployeeSynthesisPdf extends Job<GenerateEmployeeSynthesisPdfPayload> {
  static options: JobOptions = {
    queue: QUEUE_NAMES.pdfs,
    maxRetries: PDF_GENERATION_MAX_RETRIES,
  }

  async execute() {
    const { pdfExportId } = this.payload

    // Idempotence (#174) : un job rejoué après `completed` (ou un doublon remis
    // en file par le balayage) sort sans régénérer ni notifier.
    if (!(await claimPendingPdfExport(pdfExportId))) {
      logger.info({ pdfExportId }, 'GenerateEmployeeSynthesisPdf: ignoré (export plus en attente)')
      return
    }

    const pdfExport = await PdfExport.findOrFail(pdfExportId)
    const notifyUserIds = pdfExportRecipients(pdfExport)
    await broadcastPdfExportUpdatedToUsers(pdfExport, notifyUserIds)

    const entitlements = await app.container.make(EntitlementsService)
    let fileName: string
    try {
      const employee = await Employee.query()
        .where('id', pdfExport.employeeId)
        .where('organizationId', pdfExport.organizationId!)
        .firstOrFail()

      // #101 : le droit d'un particulier a pu disparaître (remboursement,
      // révocation) entre la demande et l'exécution — échec propre, sans PDF.
      if (
        employee.accountType === ACCOUNT_TYPES.B2C &&
        !(await entitlements.hasResultsAccess(employee.id))
      ) {
        pdfExport.status = PDF_EXPORT_STATUSES.FAILED
        pdfExport.errorMessage = RESULTS_LOCKED_MESSAGE
        pdfExport.finishedAt = DateTime.now()
        await pdfExport.save()
        await broadcastPdfExportUpdatedToUsers(pdfExport, notifyUserIds)
        logger.warn('GenerateEmployeeSynthesisPdf: accès aux résultats révoqué', {
          pdfExportId,
          employeeId: employee.id,
        })
        return
      }

      const synthesisService = new EmployeeSynthesisService()
      const payload = await synthesisService.buildForCandidate({
        organizationId: pdfExport.organizationId!,
        employeeId: employee.id,
      })

      const pdfService = new EmployeeSynthesisPdfService()
      const bytes = await pdfService.generateShareablePdf({ payload })

      fileName = `Synthese_${employee.name.replace(/\s+/g, '_')}_${pdfExport.id}.pdf`
      // `public_id` Cloudinary : lisible par le web même quand le worker
      // tourne sur une autre machine.
      const key = pdfExportKey(pdfExport.organizationId!, pdfExport.id)
      const size = await storePdf(key, bytes)

      pdfExport.filePath = key
      pdfExport.fileName = fileName
      pdfExport.mimeType = PDF_MIME_TYPE
      pdfExport.size = size
      pdfExport.status = PDF_EXPORT_STATUSES.COMPLETED
      pdfExport.errorMessage = null
      pdfExport.finishedAt = DateTime.now()
      await pdfExport.save()
    } catch (error) {
      // Remis en attente pour que le nouvel essai puisse le reprendre ; au
      // dernier essai, `failed()` pose `failed` avec un motif générique.
      logger.warn(
        { err: error, pdfExportId, attempt: this.context.attempt },
        'GenerateEmployeeSynthesisPdf: échec, nouvel essai si possible'
      )
      await PdfExport.query()
        .where('id', pdfExportId)
        .where('status', PDF_EXPORT_STATUSES.PROCESSING)
        .update({
          status: PDF_EXPORT_STATUSES.PENDING,
          started_at: null,
          updated_at: DateTime.now().toSQL(),
        })
      throw error
    }

    // Hors du `try` (#174) : l'export est enregistré, un échec de diffusion ou
    // de notification ne doit ni le rejouer ni le faire passer en échec.
    try {
      await broadcastPdfExportUpdatedToUsers(pdfExport, notifyUserIds)
      const notifService = new NotificationService()
      for (const uid of notifyUserIds) {
        await notifService.notify({
          userId: uid,
          type: NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED,
          title: `Export PDF prêt : ${fileName}`,
          body: 'Votre export PDF est disponible au téléchargement.',
          meta: { pdfExportId: pdfExport.id, employeeId: pdfExport.employeeId, fileName },
        })
      }
    } catch (error) {
      logger.error(
        { err: error, pdfExportId },
        'GenerateEmployeeSynthesisPdf: notification impossible'
      )
    }
  }

  /**
   * Essais épuisés : `failed` avec un motif générique affichable (#174) ; le
   * détail technique part dans le logger et le suivi des erreurs (id de
   * l'export seulement, ni nom ni payload).
   */
  async failed(error: Error) {
    const cause = error.cause ?? error
    const { pdfExportId } = this.payload
    try {
      const updated = await PdfExport.query()
        .where('id', pdfExportId)
        .whereIn('status', [PDF_EXPORT_STATUSES.PENDING, PDF_EXPORT_STATUSES.PROCESSING])
        .update({
          status: PDF_EXPORT_STATUSES.FAILED,
          error_message: PDF_EXPORT_FAILED_MESSAGE,
          finished_at: DateTime.now().toSQL(),
          updated_at: DateTime.now().toSQL(),
        })
      const pdfExport = Number(updated[0] ?? 0) > 0 ? await PdfExport.find(pdfExportId) : null
      if (pdfExport)
        await broadcastPdfExportUpdatedToUsers(pdfExport, pdfExportRecipients(pdfExport))
    } catch (updateError) {
      logger.error(
        { err: updateError, pdfExportId },
        'GenerateEmployeeSynthesisPdf: statut `failed` non enregistré'
      )
    }
    reportError(cause, {
      tags: { queue: QUEUE_NAMES.pdfs, job: 'GenerateEmployeeSynthesisPdf' },
      extra: { pdfExportId },
    })
    logger.error({ err: cause, pdfExportId }, 'GenerateEmployeeSynthesisPdf: échec définitif')
  }
}
