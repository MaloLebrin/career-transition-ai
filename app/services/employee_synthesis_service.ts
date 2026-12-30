import GenerateEmployeeSynthesisPdf from '#jobs/generate_employee_synthesis_pdf'
import {
  PdfExportInProgressError,
  PdfExportNotFailedError,
  PdfExportNotFoundError,
} from '#exceptions/pdf_export_errors'
import { mapEmployee, mapEmployeeForCandidate } from '#mappers/employee_mapper'
import Employee from '#models/employee'
import type { CandidateEmployeeDto } from '#dtos/employee_dto'
import EmployeeSynthesis, { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import ExerciseResult from '#models/exercise_result'
import PdfExport from '#models/pdf_export'
import type User from '#models/user'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { canSeeExpertTexts } from '#shared/helpers/b2c_access'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import type { ResultsEntitlement } from '#shared/types/billing/entitlement'
import type { LatestPdfJob } from '#shared/types/pdf_export/latest_job'
import type { SynthesisExpertTexts } from '#shared/types/employee_synthesis/candidate_view'
import type { UpdateSynthesisInput } from '#shared/types/employee_synthesis/inputs'
import { forNoKeyUpdate } from '#utils/row_lock'
import { synthesisContentFingerprint } from '#utils/synthesis_fingerprint'
import { onUniqueViolation } from '#utils/unique_violation'
import { isExerciceResultType } from '#shared/constants/exercises'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

export type EmployeeSynthesisPayload = {
  employee: ReturnType<typeof mapEmployee>
  synthesis: {
    shareStatus: EmployeeSynthesis['shareStatus']
    sharedAt: string | null
    expertCommentsShared: string | null
    expertNotesInternal: string | null
    executiveSummaryOverride: string | null
  }
  latestCompletedByType: Partial<Record<ExerciseResult['type'], number>>
}

/**
 * Synthèse destinée au candidat (page et PDF). Les champs réservés à l'équipe
 * sont typés `never` : le payload conseiller n'est pas assignable à ce type.
 */
export type CandidateSynthesisPayload = {
  employee: CandidateEmployeeDto
  synthesis: Omit<EmployeeSynthesisPayload['synthesis'], 'expertNotesInternal'> & {
    expertNotesInternal?: never
  }
  latestCompletedByType: EmployeeSynthesisPayload['latestCompletedByType']
}

/** Empreinte du contenu qu'un PDF généré maintenant reprendrait (#222). */
type WithContentFingerprint = { contentFingerprint: string }

type PdfExportScope = { organizationId: number } | { userId: number }

type SynthesisScope = {
  organizationId: number
  employeeId: number
  /** Membre d'équipe qui consulte : applique le cloisonnement de l'organisation plateforme. */
  viewer?: Pick<User, 'id' | 'role' | 'organizationId'>
}

/** Index unique d'une synthèse par candidat (migration `create_employee_syntheses_table`). */
const SYNTHESIS_ROW_UNIQUE = 'employee_syntheses_organization_id_employee_id_unique'

export class EmployeeSynthesisService {
  /** Fiche du candidat connecté (son organisation), 404 sinon. */
  public async getCandidateEmployee(user: User): Promise<Employee> {
    return Employee.query()
      .where('userId', user.id)
      .where('organizationId', user.organizationId)
      .firstOrFail()
  }

  /**
   * Fiche d'un candidat dans le périmètre de l'équipe du lecteur (organisation,
   * cloisonnement de l'organisation plateforme), sinon 404.
   */
  public async findTeamEmployee(user: User, employeeId: number): Promise<Employee> {
    return Employee.query().where('id', employeeId).where(teamEmployeeScope(user)).firstOrFail()
  }

  /** Ligne de synthèse d'un candidat, sans la créer. */
  public async findRow(input: {
    organizationId: number
    employeeId: number
  }): Promise<EmployeeSynthesis | null> {
    return EmployeeSynthesis.query()
      .where('organizationId', input.organizationId)
      .where('employeeId', input.employeeId)
      .first()
  }

  /**
   * Le candidat peut-il voir sa synthèse (#101) ?
   * - B2B : seulement une fois **partagée** par son conseiller ;
   * - B2C : dès que le forfait est réglé, sans attendre un partage. Les textes de
   *   l'expert restent masqués jusque-là (`expertTextsVisible`).
   */
  public candidateCanView(
    employee: Employee,
    synthesis: EmployeeSynthesis | null,
    entitlement: ResultsEntitlement
  ): boolean {
    if (employee.accountType === ACCOUNT_TYPES.B2C) {
      return entitlement.hasPaidAccess
    }
    return synthesis?.shareStatus === EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED
  }

  /** Commentaires et résumé de l'expert : un particulier attend le partage, même forfait réglé. */
  public expertTextsVisible(employee: Employee, synthesis: EmployeeSynthesis | null): boolean {
    return canSeeExpertTexts(
      employee.accountType,
      synthesis?.shareStatus === EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED
    )
  }

  /**
   * Export proposé au candidat : ses propres demandes. Pour un particulier dont
   * la synthèse est en brouillon, un PDF qui contient les textes de l'expert
   * n'est pas proposé (son téléchargement répond 404).
   */
  public async findLatestPdfExportForCandidate(
    user: User,
    employee: Employee,
    synthesis: EmployeeSynthesis | null,
    contentFingerprint: string
  ): Promise<LatestPdfJob | null> {
    return this.latestPdfJob({ userId: user.id }, employee.id, contentFingerprint, {
      withExpertTexts: this.expertTextsVisible(employee, synthesis),
    })
  }

  /**
   * Dernier export PDF d'un candidat, dans la portée du lecteur : par
   * organisation (conseiller) ou par demandeur (candidat).
   */
  public async findLatestPdfExport(
    scope: PdfExportScope,
    employeeId: number,
    contentFingerprint: string
  ): Promise<LatestPdfJob | null> {
    return this.latestPdfJob(scope, employeeId, contentFingerprint, { withExpertTexts: true })
  }

  /**
   * Dernière demande et dernier fichier téléchargeable, qui peut être celui
   * d'une demande plus ancienne : il reste proposé pendant une régénération ou
   * après un échec (#222). `null` sans demande en cours ou en échec ni fichier.
   */
  private async latestPdfJob(
    scope: PdfExportScope,
    employeeId: number,
    contentFingerprint: string,
    options: { withExpertTexts: boolean }
  ): Promise<LatestPdfJob | null> {
    const latest = await this.pdfExportsOf(scope, employeeId).first()
    if (!latest) return null
    const file = await this.pdfExportsOf(scope, employeeId)
      .where('status', PDF_EXPORT_STATUSES.COMPLETED)
      .whereNotNull('filePath')
      .if(!options.withExpertTexts, (query) => query.where('containsExpertTexts', false))
      .first()
    const job = latest.status === PDF_EXPORT_STATUSES.COMPLETED ? file : latest
    if (!job) return null
    return {
      id: job.id,
      status: job.status,
      downloadUrl: file ? `/dashboard/pdf-exports/${file.id}/download` : null,
      outdated: file !== null && file.contentFingerprint !== contentFingerprint,
    }
  }

  /** Exports d'un candidat dans la portée donnée, du plus récent au plus ancien. */
  private pdfExportsOf(scope: PdfExportScope, employeeId: number) {
    // Départage par id : deux exports créés à la même milliseconde ont le même createdAt.
    return PdfExport.query()
      .where('employeeId', employeeId)
      .where(scope)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
  }

  /**
   * Crée l'export en attente et enfile la génération (queue `pdfs`). Seul point
   * de création d'un export : l'organisation est celle de la fiche, jamais
   * celle du demandeur (super admin, expert de la plateforme, #174). Si le
   * dispatch échoue, l'export reste `pending` et le balayage
   * `RecoverStalePdfExportsJob` le remet en file.
   */
  public async requestPdfExport(input: {
    user: User
    employee: Employee
    advisorUserId: number | null
  }): Promise<PdfExport> {
    const pdfExport = await this.withoutActiveExport(input.employee.id, (trx) =>
      PdfExport.create(
        {
          userId: input.user.id,
          organizationId: input.employee.organizationId,
          employeeId: input.employee.id,
          advisorUserId: input.advisorUserId,
          status: PDF_EXPORT_STATUSES.PENDING,
        },
        { client: trx }
      )
    )
    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue(
      QUEUE_NAMES.pdfs
    )
    return pdfExport
  }

  /**
   * Un seul export en attente ou en cours par candidat (#222), quel que soit le
   * demandeur : contrôle et écriture sous verrou de la fiche, sinon
   * `PdfExportInProgressError` (409). Un export bloqué est libéré par le
   * balayage `RecoverStalePdfExportsJob`.
   */
  private async withoutActiveExport<T>(
    employeeId: number,
    write: (trx: TransactionClientContract) => Promise<T>
  ): Promise<T> {
    return db.transaction(async (trx) => {
      await forNoKeyUpdate(Employee.query({ client: trx }).where('id', employeeId)).firstOrFail()
      const active = await PdfExport.query({ client: trx })
        .where('employeeId', employeeId)
        .whereIn('status', [PDF_EXPORT_STATUSES.PENDING, PDF_EXPORT_STATUSES.PROCESSING])
        .first()
      if (active) throw new PdfExportInProgressError()
      return write(trx)
    })
  }

  /** Export en échec d'un candidat de l'organisation, sinon 404 (autre statut → 409). */
  private async findFailedExport(
    user: User,
    employeeId: number,
    exportId: number
  ): Promise<PdfExport> {
    const employee = await Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(user))
      .first()
    if (!employee) throw new PdfExportNotFoundError()
    const pdfExport = await PdfExport.query()
      .where('id', exportId)
      .where('employeeId', employee.id)
      .where('organizationId', employee.organizationId)
      .first()
    if (!pdfExport) throw new PdfExportNotFoundError()
    if (pdfExport.status !== PDF_EXPORT_STATUSES.FAILED) throw new PdfExportNotFailedError()
    return pdfExport
  }

  /** Relance un export en échec : même ligne, remise en attente puis nouvelle génération. */
  public async retryFailedPdfExport(
    user: User,
    employeeId: number,
    exportId: number
  ): Promise<void> {
    const pdfExport = await this.findFailedExport(user, employeeId, exportId)
    await this.withoutActiveExport(employeeId, async (trx) => {
      // Conditionnel : une autre relance a pu aboutir depuis la lecture.
      const [relaunched] = await PdfExport.query({ client: trx })
        .where('id', pdfExport.id)
        .where('status', PDF_EXPORT_STATUSES.FAILED)
        .update({
          status: PDF_EXPORT_STATUSES.PENDING,
          error_message: null,
          started_at: null,
          finished_at: null,
          updated_at: DateTime.now().toSQL(),
        })
      if (Number(relaunched) === 0) throw new PdfExportNotFailedError()
    })
    await GenerateEmployeeSynthesisPdf.dispatch({ pdfExportId: pdfExport.id }).toQueue(
      QUEUE_NAMES.pdfs
    )
  }

  /** Supprime un export en échec (aucun fichier n'a été stocké). */
  public async deleteFailedPdfExport(
    user: User,
    employeeId: number,
    exportId: number
  ): Promise<void> {
    const pdfExport = await this.findFailedExport(user, employeeId, exportId)
    await pdfExport.delete()
  }

  /** Textes de la synthèse saisis par le conseiller ; un champ absent passe à `null`. */
  public async updateAdvisorContent(
    employee: Employee,
    input: UpdateSynthesisInput
  ): Promise<EmployeeSynthesis> {
    const synthesis = await this.getOrCreateRow(this.scopeOf(employee))
    // `|| null` : un texte rogné à vide ('' après `trim`) n'est pas une valeur.
    synthesis.merge({
      expertNotesInternal: input.expertNotesInternal || null,
      expertCommentsShared: input.expertCommentsShared || null,
      executiveSummaryOverride: input.executiveSummaryOverride || null,
    })
    await synthesis.save()
    return synthesis
  }

  /**
   * Partage la synthèse avec le candidat. Renvoie `true` seulement pour la
   * requête qui la fait passer de brouillon à partagée (le candidat est alors
   * notifié par l'appelant) : la transition est un `UPDATE … WHERE share_status
   * <> 'shared'` atomique, deux clics simultanés ne notifient qu'une fois.
   * Une synthèse déjà partagée garde sa date et son auteur de partage.
   */
  public async share(employee: Employee, sharedBy: User): Promise<boolean> {
    const synthesis = await this.getOrCreateRow(this.scopeOf(employee))
    const now = DateTime.now().toJSDate()
    const changed = await db
      .from(EmployeeSynthesis.table)
      .where('id', synthesis.id)
      .whereNot('share_status', EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED)
      .update({
        share_status: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
        shared_at: now,
        shared_by_user_id: sharedBy.id,
        updated_at: now,
      })
    return Number(changed) > 0
  }

  /** Retire le partage : la synthèse redevient un brouillon. */
  public async unshare(employee: Employee): Promise<void> {
    const synthesis = await this.getOrCreateRow(this.scopeOf(employee))
    synthesis.merge({
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
      sharedAt: null,
      sharedByUserId: null,
    })
    await synthesis.save()
  }

  private scopeOf(employee: Employee) {
    return { organizationId: employee.organizationId, employeeId: employee.id }
  }

  /**
   * Ligne de synthèse du candidat, créée en brouillon si besoin. Deux créations
   * simultanées : l'index unique `(organization_id, employee_id)` refuse la
   * seconde, qui relit la ligne gagnante au lieu de remonter en 500.
   */
  public async getOrCreateRow(input: {
    organizationId: number
    employeeId: number
  }): Promise<EmployeeSynthesis> {
    const scope = { organizationId: input.organizationId, employeeId: input.employeeId }
    const existing = await EmployeeSynthesis.query().where(scope).first()
    if (existing) return existing

    return onUniqueViolation(
      SYNTHESIS_ROW_UNIQUE,
      (trx) =>
        EmployeeSynthesis.create(
          {
            ...scope,
            shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
            sharedAt: null,
            sharedByUserId: null,
            expertCommentsShared: null,
            expertNotesInternal: null,
            executiveSummaryOverride: null,
          },
          { client: trx }
        ),
      () => EmployeeSynthesis.query().where(scope).firstOrFail()
    )
  }

  /** Fiche, ligne de synthèse et derniers résultats, avant toute sérialisation. */
  private async load(input: SynthesisScope) {
    const employee = await Employee.query()
      .where('id', input.employeeId)
      .if(
        input.viewer !== undefined,
        (q) => q.where(teamEmployeeScope(input.viewer!)),
        (q) => q.where('organizationId', input.organizationId)
      )
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('experiences')
      .preload('educations')
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))
      .firstOrFail()

    const synthesisRow = await this.getOrCreateRow(input)

    const latestCompletedByType: Partial<Record<ExerciseResult['type'], number>> = {}
    for (const res of employee.exerciseResults || []) {
      if (res.status !== 'completed' || !isExerciceResultType(res.type)) continue
      const current = latestCompletedByType[res.type]
      if (!current) {
        latestCompletedByType[res.type] = res.id
        continue
      }
      const currentRow = employee.exerciseResults.find((r) => r.id === current)
      if (!currentRow || (res.date && (!currentRow.date || res.date > currentRow.date))) {
        latestCompletedByType[res.type] = res.id
      }
    }

    return { employee, synthesisRow, latestCompletedByType }
  }

  public async buildForAdvisor(
    input: SynthesisScope
  ): Promise<EmployeeSynthesisPayload & WithContentFingerprint> {
    const { employee, synthesisRow, latestCompletedByType } = await this.load(input)
    return {
      employee: mapEmployee(employee),
      synthesis: {
        ...sharedContent(synthesisRow),
        expertNotesInternal: synthesisRow.expertNotesInternal,
      },
      latestCompletedByType,
      contentFingerprint: synthesisContentFingerprint(
        employee,
        this.visibleExpertTexts(employee, synthesisRow),
        Object.values(latestCompletedByType)
      ),
    }
  }

  public async buildForCandidate(
    input: Omit<SynthesisScope, 'viewer'>
  ): Promise<CandidateSynthesisPayload & WithContentFingerprint> {
    const { employee, synthesisRow, latestCompletedByType } = await this.load(input)
    const texts = this.visibleExpertTexts(employee, synthesisRow)
    return {
      employee: mapEmployeeForCandidate(employee),
      synthesis: {
        ...sharedContent(synthesisRow),
        ...texts,
      },
      latestCompletedByType,
      contentFingerprint: synthesisContentFingerprint(
        employee,
        texts,
        Object.values(latestCompletedByType)
      ),
    }
  }

  /** Textes de l'expert lisibles par le candidat ; particulier, synthèse en brouillon : `null`. */
  private visibleExpertTexts(employee: Employee, row: EmployeeSynthesis): SynthesisExpertTexts {
    const visible = this.expertTextsVisible(employee, row)
    return {
      expertCommentsShared: visible ? row.expertCommentsShared : null,
      executiveSummaryOverride: visible ? row.executiveSummaryOverride : null,
    }
  }
}

/** Champs de la synthèse communs au candidat (une fois partagés) et à l'équipe. */
function sharedContent(row: EmployeeSynthesis) {
  return {
    shareStatus: row.shareStatus,
    sharedAt: row.sharedAt ? row.sharedAt.toISO() : null,
    expertCommentsShared: row.expertCommentsShared,
    executiveSummaryOverride: row.executiveSummaryOverride,
  }
}
