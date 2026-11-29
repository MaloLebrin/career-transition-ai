import GenerateEmployeeSynthesisPdf from '#jobs/generate_employee_synthesis_pdf'
import PdfExport from '#models/pdf_export'
import { reportError } from '#services/error_tracking_service'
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
    const outcomes = await Promise.all(stale.map((pdfExport) => this.failOne(pdfExport, now)))
    return outcomes.filter(Boolean).length
  }

  /**
   * Passe un export bloqué en `failed`. Passage conditionnel : un job a pu le
   * terminer entre la lecture et l'écriture. Renvoie `true` si l'export a été balayé.
   */
  private async failOne(pdfExport: PdfExport, now: DateTime): Promise<boolean> {
    const updated = await PdfExport.query()
      .where('id', pdfExport.id)
      .where('status', PDF_EXPORT_STATUSES.PROCESSING)
      .update({
        status: PDF_EXPORT_STATUSES.FAILED,
        error_message: PDF_EXPORT_FAILED_MESSAGE,
        finished_at: now.toSQL(),
        updated_at: now.toSQL(),
      })
    if (Number(updated[0] ?? 0) === 0) return false
    logger.warn({ pdfExportId: pdfExport.id }, 'Export PDF bloqué en cours de génération : échec')
    // Diffusion non bloquante : une panne du bus ne doit pas arrêter le balayage.
    try {
      await pdfExport.refresh()
      await broadcastPdfExportUpdatedToUsers(pdfExport, pdfExportRecipients(pdfExport))
    } catch (error) {
      logger.error(
        { err: error, pdfExportId: pdfExport.id },
        'Export PDF balayé : diffusion impossible'
      )
    }
    return true
  }

  private async requeueStalePending(now: DateTime, cutoff: string): Promise<number> {
    const stale = await PdfExport.query()
      .where('status', PDF_EXPORT_STATUSES.PENDING)
      .where('updatedAt', '<', cutoff)
      .select('id', 'updatedAt')
    const outcomes = await Promise.all(stale.map((pdfExport) => this.requeueOne(pdfExport, now)))
    return outcomes.filter(Boolean).length
  }

  /** Remet un export en attente dans la file. Renvoie `true` si la mise en file a eu lieu. */
  private async requeueOne(
    { id, updatedAt }: Pick<PdfExport, 'id' | 'updatedAt'>,
    now: DateTime
  ): Promise<boolean> {
    // Horodatage avant la mise en file : le prochain balayage ne le reprend
    // qu'après un nouveau délai, même si le worker est encore arrêté.
    const touched = await PdfExport.query()
      .where('id', id)
      .where('status', PDF_EXPORT_STATUSES.PENDING)
      .update({ updated_at: now.toSQL() })
    if (Number(touched[0] ?? 0) === 0) return false
    try {
      await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: id }).toQueue(QUEUE_NAMES.pdfs)
    } catch (error) {
      // Mise en file impossible : horodatage rendu pour que le prochain
      // balayage le reprenne aussitôt ; les autres exports sont traités.
      await PdfExport.query()
        .where('id', id)
        .where('status', PDF_EXPORT_STATUSES.PENDING)
        .update({ updated_at: updatedAt.toSQL() })
        .catch(() => {})
      reportError(error, {
        tags: { queue: QUEUE_NAMES.pdfs, job: 'RecoverStalePdfExportsJob' },
        extra: { pdfExportId: id },
      })
      logger.error({ err: error, pdfExportId: id }, 'Export PDF bloqué : remise en file impossible')
      return false
    }
    logger.warn({ pdfExportId: id }, 'Export PDF bloqué en attente : remis en file')
    return true
  }
}
