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
import { TeamNotificationsService } from '#services/team_notifications_service'
import { reportError } from '#services/error_tracking_service'
import { FileDeletionOutboxService } from '#services/file_deletion_outbox_service'
import {
  PDF_MIME_TYPE,
  pdfExportAsset,
  pdfExportKey,
  storePdf,
} from '#services/pdf_storage_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import {
  PDF_EXPORT_FAILED_MESSAGE,
  PDF_EXPORT_STATUSES,
  type PdfExportStatus,
} from '#shared/constants/pdf_export'
import { hasExpertTexts } from '#shared/helpers/b2c_access'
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
 * Jeton de prise d'un export (#174) : la valeur de `started_at` posée par ce
 * job. Toute écriture ultérieure (succès, échec, remise en attente) est
 * conditionnée à `status = 'processing' AND started_at = <jeton>` : un job qui
 * a perdu l'export (balayé, relancé, repris) n'écrase plus rien.
 */
export type PdfExportClaim = { pdfExportId: number; token: string }

/**
 * Prend l'export pour ce job (#174) : `UPDATE … SET status = 'processing'
 * WHERE id = ? AND status = 'pending'`. Renvoie `null` si l'export n'est plus
 * en attente — déjà terminé, en échec, supprimé, ou pris par un autre job (un
 * job rejoué ou remis en file par le balayage) : rien à faire.
 */
export async function claimPendingPdfExport(pdfExportId: number): Promise<PdfExportClaim | null> {
  return claimWhere(pdfExportId, PDF_EXPORT_STATUSES.PENDING)
}

/**
 * Reprise d'un job redistribué par la queue après l'arrêt de son worker
 * (`stalledCount > 0`) : l'export est resté `processing` au nom de ce même job,
 * il le reprend au lieu d'attendre le balayage. Borné par la limite de
 * redistributions de la queue : pas de boucle infinie.
 */
export async function reclaimStalledPdfExport(pdfExportId: number): Promise<PdfExportClaim | null> {
  return claimWhere(pdfExportId, PDF_EXPORT_STATUSES.PROCESSING)
}

async function claimWhere(
  pdfExportId: number,
  fromStatus: PdfExportStatus
): Promise<PdfExportClaim | null> {
  const token = DateTime.now().toSQL()!
  const claimed = await PdfExport.query()
    .where('id', pdfExportId)
    .where('status', fromStatus)
    .update({ status: PDF_EXPORT_STATUSES.PROCESSING, started_at: token, updated_at: token })
  return Number(claimed[0] ?? 0) > 0 ? { pdfExportId, token } : null
}

/** Écriture sur l'export, seulement si ce job le détient encore. Renvoie `true` si elle a eu lieu. */
async function updateIfOwned(
  claim: PdfExportClaim,
  values: Record<string, unknown>
): Promise<boolean> {
  const updated = await PdfExport.query()
    .where('id', claim.pdfExportId)
    .where('status', PDF_EXPORT_STATUSES.PROCESSING)
    .where('started_at', claim.token)
    .update({ ...values, updated_at: DateTime.now().toSQL() })
  return Number(updated[0] ?? 0) > 0
}

/** Diffusion temps réel non bloquante : son échec ne change rien au traitement. */
async function broadcastSafely(pdfExport: PdfExport, userIds: number[]): Promise<void> {
  try {
    await broadcastPdfExportUpdatedToUsers(pdfExport, userIds)
  } catch (error) {
    logger.error(
      { err: error, pdfExportId: pdfExport.id },
      'GenerateEmployeeSynthesisPdf: diffusion impossible'
    )
  }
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
    const claim =
      (await claimPendingPdfExport(pdfExportId)) ??
      (this.context.stalledCount > 0 ? await reclaimStalledPdfExport(pdfExportId) : null)
    if (!claim) {
      logger.info({ pdfExportId }, 'GenerateEmployeeSynthesisPdf: ignoré (export plus en attente)')
      return
    }

    // Tout ce qui suit la prise est dans le `try` : une erreur, quelle qu'elle
    // soit, remet l'export en attente pour le nouvel essai.
    let completed: { pdfExport: PdfExport; recipients: number[]; employee: Employee } | null
    try {
      completed = await this.generate(claim)
    } catch (error) {
      logger.warn(
        { err: error, pdfExportId, attempt: this.context.attempt },
        'GenerateEmployeeSynthesisPdf: échec, nouvel essai si possible'
      )
      await updateIfOwned(claim, { status: PDF_EXPORT_STATUSES.PENDING, started_at: null })
      throw error
    }
    if (!completed) return

    // Hors du `try` (#174) : l'export est enregistré, un échec de notification
    // ne doit ni le rejouer ni le faire passer en échec.
    const { pdfExport, recipients, employee } = completed
    await broadcastSafely(pdfExport, recipients)
    try {
      await new TeamNotificationsService(new NotificationService()).pdfExportReady(
        employee,
        pdfExport,
        { candidateCanView: await this.candidateCanView(employee) }
      )
    } catch (error) {
      logger.error(
        { err: error, pdfExportId },
        'GenerateEmployeeSynthesisPdf: notification impossible'
      )
    }
  }

  /**
   * Génère et enregistre le PDF. Renvoie `null` quand il n'y a rien à notifier
   * (accès B2C retiré, ou export perdu en cours de route).
   */
  private async generate(
    claim: PdfExportClaim
  ): Promise<{ pdfExport: PdfExport; recipients: number[]; employee: Employee } | null> {
    const { pdfExportId } = claim
    const pdfExport = await PdfExport.findOrFail(pdfExportId)
    const recipients = pdfExportRecipients(pdfExport)
    await broadcastSafely(pdfExport, recipients)

    const entitlements = await app.container.make(EntitlementsService)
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
      const owned = await updateIfOwned(claim, {
        status: PDF_EXPORT_STATUSES.FAILED,
        error_message: RESULTS_LOCKED_MESSAGE,
        finished_at: DateTime.now().toSQL(),
      })
      if (owned) {
        await pdfExport.refresh()
        await broadcastSafely(pdfExport, recipients)
      }
      logger.warn(
        { pdfExportId, employeeId: employee.id },
        'GenerateEmployeeSynthesisPdf: accès aux résultats révoqué'
      )
      return null
    }

    const synthesisService = new EmployeeSynthesisService()
    const payload = await synthesisService.buildForCandidate({
      organizationId: pdfExport.organizationId!,
      employeeId: employee.id,
    })

    const pdfService = new EmployeeSynthesisPdfService()
    const bytes = await pdfService.generateShareablePdf({ payload })

    const fileName = `Synthese_${employee.name.replace(/\s+/g, '_')}_${pdfExport.id}.pdf`
    // `public_id` Cloudinary : lisible par le web même quand le worker
    // tourne sur une autre machine.
    const key = pdfExportKey(pdfExport.organizationId!, pdfExport.id)
    const size = await storePdf(key, bytes)

    // Succès conditionnel (#174) : l'export a pu être balayé en `failed` (ou
    // relancé) pendant une génération lente — on n'écrase pas ce statut.
    const owned = await updateIfOwned(claim, {
      status: PDF_EXPORT_STATUSES.COMPLETED,
      file_path: key,
      file_name: fileName,
      mime_type: PDF_MIME_TYPE,
      size,
      contains_expert_texts: hasExpertTexts(payload.synthesis),
      content_fingerprint: payload.contentFingerprint,
      error_message: null,
      finished_at: DateTime.now().toSQL(),
    })
    if (!owned) {
      await this.discardLostFile(pdfExportId, key)
      return null
    }

    await pdfExport.refresh()
    return { pdfExport, recipients, employee }
  }

  /** Le partage ou le forfait a pu être retiré pendant la génération : le PDF répondrait 404 (#222). */
  private async candidateCanView(employee: Employee): Promise<boolean> {
    const syntheses = new EmployeeSynthesisService()
    const entitlements = await app.container.make(EntitlementsService)
    const synthesis = await syntheses.findRow({
      organizationId: employee.organizationId,
      employeeId: employee.id,
    })
    return syntheses.candidateCanView(employee, synthesis, await entitlements.forEmployee(employee))
  }

  /**
   * Export perdu en cours de génération : le fichier écrit n'est rattaché à
   * rien, sauf si un autre job a entre-temps terminé le même export (même clé).
   */
  private async discardLostFile(pdfExportId: number, key: string): Promise<void> {
    const current = await PdfExport.find(pdfExportId)
    const reusedByAnotherJob =
      current?.status === PDF_EXPORT_STATUSES.COMPLETED && current.filePath === key
    logger.warn(
      { pdfExportId, reusedByAnotherJob },
      'GenerateEmployeeSynthesisPdf: export perdu en cours de génération, résultat écarté'
    )
    if (reusedByAnotherJob) return
    // Outbox (#175) : un échec Cloudinary laisse le fichier inscrit, retenté
    // par `ProcessPendingFileDeletionsJob` au lieu de rester orphelin.
    const asset = pdfExportAsset(key)
    if (!asset) return
    const outbox = await app.container.make(FileDeletionOutboxService)
    await outbox.destroy([asset])
  }

  /**
   * Essais épuisés : `failed` avec un motif générique affichable (#174) ; le
   * détail technique part dans le logger et le suivi des erreurs (id de
   * l'export seulement, ni nom ni payload).
   *
   * Seulement un export resté `pending` : le `catch` d'`execute` l'y a remis.
   * Un export `processing` appartient alors à un autre job (doublon du
   * balayage) qui est en train de le générer — on ne le touche pas.
   */
  async failed(error: Error) {
    const cause = error.cause ?? error
    const { pdfExportId } = this.payload
    try {
      const updated = await PdfExport.query()
        .where('id', pdfExportId)
        .where('status', PDF_EXPORT_STATUSES.PENDING)
        .update({
          status: PDF_EXPORT_STATUSES.FAILED,
          error_message: PDF_EXPORT_FAILED_MESSAGE,
          finished_at: DateTime.now().toSQL(),
          updated_at: DateTime.now().toSQL(),
        })
      const pdfExport = Number(updated[0] ?? 0) > 0 ? await PdfExport.find(pdfExportId) : null
      if (pdfExport) await broadcastSafely(pdfExport, pdfExportRecipients(pdfExport))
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
