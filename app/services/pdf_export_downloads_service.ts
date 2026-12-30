import { inject } from '@adonisjs/core'
import { PdfExportNotFoundError, PdfExportNotReadyError } from '#exceptions/pdf_export_errors'
import Employee from '#models/employee'
import PdfExport from '#models/pdf_export'
import type User from '#models/user'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { EntitlementsService } from '#services/entitlements_service'
import { PDF_MIME_TYPE, readPdfStream } from '#services/pdf_storage_service'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { isConseillerDashboardRole, isSuperAdmin } from '#shared/helpers/roles'
import type { PdfExportDownload } from '#shared/types/pdf_export/download'

/**
 * Téléchargement des exports PDF (`GET /dashboard/pdf-exports/:id/download`).
 *
 * La lecture est bornée à ce que l'utilisateur peut voir **dans la requête** :
 * un export hors de portée est introuvable (404), comme un export inexistant.
 * Le statut n'est examiné qu'ensuite, pour ne rien révéler des exports des
 * autres organisations.
 */
@inject()
export class PdfExportDownloadsService {
  constructor(
    private entitlements: EntitlementsService,
    private syntheses: EmployeeSynthesisService
  ) {}

  /**
   * Export lisible par `user` :
   * - super admin : tous ;
   * - conseiller, expert, admin : ceux des fiches de son périmètre d'équipe
   *   (`teamEmployeeScope` : dans l'organisation plateforme, un conseiller ou
   *   un expert ne voit que les particuliers qui lui sont assignés, #167) ;
   * - candidat : ceux de sa fiche, tant qu'il peut voir la synthèse affichée
   *   (`EmployeeSynthesisService.candidateCanView`, vérifié à chaque
   *   téléchargement, #222) : partage retiré en B2B, forfait non réglé ou
   *   remboursé en B2C (#101) → 404, comme un export qui n'existerait pas. Même
   *   réponse, forfait réglé, pour un PDF qui contient les textes de l'expert
   *   tant que la synthèse est en brouillon.
   */
  public async findFor(user: User, exportId: number): Promise<PdfExport> {
    if (!isSuperAdmin(user.role) && !isConseillerDashboardRole(user.role)) {
      return this.findForCandidate(user, exportId)
    }

    const query = PdfExport.query().where('id', exportId)
    if (!isSuperAdmin(user.role)) {
      // La fiche du périmètre d'équipe décide (#167) : un export que l'expert a
      // lui-même demandé devient introuvable si le particulier est réassigné.
      // L'`organizationId` de l'export reste vérifié en plus, par défense en
      // profondeur (une ligne incohérente avec sa fiche ne sort pas).
      query
        .where('organizationId', user.organizationId)
        .whereIn('employeeId', Employee.query().select('id').where(teamEmployeeScope(user)))
    }

    const pdfExport = await query.first()
    if (!pdfExport) throw new PdfExportNotFoundError()
    return pdfExport
  }

  /** Mêmes règles que la page synthèse : droit de la voir, puis textes de l'expert. */
  private async findForCandidate(user: User, exportId: number): Promise<PdfExport> {
    const employee = await Employee.query()
      .where('userId', user.id)
      .where('organizationId', user.organizationId)
      .first()
    if (!employee) throw new PdfExportNotFoundError()
    const pdfExport = await PdfExport.query()
      .where('id', exportId)
      .where('employeeId', employee.id)
      .first()
    if (!pdfExport) throw new PdfExportNotFoundError()

    const synthesis = await this.syntheses.findRow({
      organizationId: employee.organizationId,
      employeeId: employee.id,
    })
    const entitlement = await this.entitlements.forEmployee(employee)
    if (!this.syntheses.candidateCanView(employee, synthesis, entitlement)) {
      throw new PdfExportNotFoundError()
    }
    if (
      pdfExport.status === PDF_EXPORT_STATUSES.COMPLETED &&
      pdfExport.containsExpertTexts &&
      !this.syntheses.expertTextsVisible(employee, synthesis)
    ) {
      throw new PdfExportNotFoundError()
    }
    return pdfExport
  }

  /** Fichier d'un export terminé, relayé depuis Cloudinary (URL jamais transmise au navigateur). */
  public async open(user: User, exportId: number): Promise<PdfExportDownload> {
    const pdfExport = await this.findFor(user, exportId)

    if (pdfExport.status !== PDF_EXPORT_STATUSES.COMPLETED) {
      throw new PdfExportNotReadyError()
    }

    const key = pdfExport.filePath ?? ''
    // Le fichier a pu être écrit par le worker sur une autre machine : on le
    // lit depuis le stockage, et une clé absente ou hors préfixe vaut 404.
    const stream = key ? await readPdfStream(key) : null
    if (!stream) {
      throw new PdfExportNotFoundError('Le fichier PDF est introuvable sur le serveur.')
    }

    return {
      stream,
      fileName: pdfExport.fileName || `pdf_export_${pdfExport.id}.pdf`,
      mimeType: pdfExport.mimeType || PDF_MIME_TYPE,
    }
  }
}
