import GenerateEmployeeSynthesisPdf from '#jobs/generate_employee_synthesis_pdf'
import PdfExport from '#models/pdf_export'
import {
  broadcastPdfExportUpdatedToUsers,
  pdfExportRecipients,
} from '#services/pdf_export_events_service'
import {
  PDF_EXPORT_FAILED_MESSAGE,
  PDF_EXPORT_STALE_MINUTES,
  PDF_EXPORT_STATUSES,
} from '#shared/constants/pdf_export'
import type { StalePdfExportsRecovery } from '#shared/types/pdf_export/stale_recovery'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import logger from '@adonisjs/core/services/logger'
import { DateTime } from 'luxon'

/**
 * Rattrapage des exports PDF bloqués (#174), appelé par
 * `RecoverStalePdfExportsJob` (planifié dans `start/scheduler.ts`).
 *
 * - `pending` depuis plus de `staleMinutes` : le dispatch a pu être perdu
 *   (création puis mise en file non atomiques) → remis en file. Le job prend
 *   l'export par un passage conditionnel `pending → processing` : un doublon
 *   éventuel (job encore en file) sort sans rien faire.
 * - `processing` depuis plus de `staleMinutes` : le worker s'est arrêté
 *   pendant la génération → `failed` avec le motif générique ; le conseiller
 *   peut relancer depuis la fiche. Pas de remise en file automatique : une
 *   génération qui fait tomber le worker tournerait en boucle.
 */
export class StalePdfExportsService {
  public async recover(
    now: DateTime = DateTime.now(),
    staleMinutes: number = PDF_EXPORT_STALE_MINUTES
  ): Promise<StalePdfExportsRecovery> {
    const cutoff = now.minus({ minutes: staleMinutes }).toSQL()!
    const failed = await this.failStaleProcessing(now, cutoff)
    const requeued = await this.requeueStalePending(now, cutoff)
    return { requeued, failed }
  }

  private async failStaleProcessing(now: DateTime, cutoff: string): Promise<number> {
    const stale = await PdfExport.query()
      .where('status', PDF_EXPORT_STATUSES.PROCESSING)
      .where('startedAt', '<', cutoff)

    // Dans l'ordre : chaque passage est conditionnel (un job a pu terminer
    // l'export entre la lecture et l'écriture).
    let failed = 0
    for (const pdfExport of stale) {
      const updated = await PdfExport.query()
        .where('id', pdfExport.id)
        .where('status', PDF_EXPORT_STATUSES.PROCESSING)
        .update({
          status: PDF_EXPORT_STATUSES.FAILED,
          error_message: PDF_EXPORT_FAILED_MESSAGE,
          finished_at: now.toSQL(),
          updated_at: now.toSQL(),
        })
      if (Number(updated[0] ?? 0) === 0) continue
      failed++
      await pdfExport.refresh()
      await broadcastPdfExportUpdatedToUsers(pdfExport, pdfExportRecipients(pdfExport))
      logger.warn({ pdfExportId: pdfExport.id }, 'Export PDF bloqué en cours de génération : échec')
    }
    return failed
  }

  private async requeueStalePending(now: DateTime, cutoff: string): Promise<number> {
    const stale = await PdfExport.query()
      .where('status', PDF_EXPORT_STATUSES.PENDING)
      .where('updatedAt', '<', cutoff)
      .select('id')

    let requeued = 0
    for (const { id } of stale) {
      // Horodatage avant la mise en file : le prochain balayage ne le reprend
      // qu'après un nouveau délai, même si le worker est encore arrêté.
      const touched = await PdfExport.query()
        .where('id', id)
        .where('status', PDF_EXPORT_STATUSES.PENDING)
        .update({ updated_at: now.toSQL() })
      if (Number(touched[0] ?? 0) === 0) continue
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: id }).toQueue(QUEUE_NAMES.pdfs)
      requeued++
      logger.warn({ pdfExportId: id }, 'Export PDF bloqué en attente : remis en file')
    }
    return requeued
  }
}
