import Employee from '#models/employee'
import type ExerciseResult from '#models/exercise_result'
import type PdfExport from '#models/pdf_export'
import User from '#models/user'
import { NotificationService } from '#services/notification_service'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { getExerciseTitle } from '#shared/helpers/exercises'
import { NOTIFICATION_LINKS } from '#shared/helpers/notification_links'
import { isConseillerDashboardRole } from '#shared/helpers/roles'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { NotifyInput } from '#shared/types/notification/input'
import { inject } from '@adonisjs/core'

/** Champs de la fiche nécessaires au choix des destinataires. */
export type TeamRecipientEmployee = Pick<
  Employee,
  'id' | 'organizationId' | 'advisorId' | 'accountType'
>

/**
 * Membres de l'équipe à prévenir pour une fiche (#221) :
 *
 * - son conseiller (ou expert) s'il est actif et de la même organisation ;
 * - sinon les admins actifs de l'organisation de la fiche, qui peuvent la
 *   réassigner ;
 * - particulier sans expert assigné : personne (parcours autonome, #100). Son
 *   organisation étant la plateforme, un cabinet client n'est jamais prévenu.
 */
export async function teamRecipientIds(employee: TeamRecipientEmployee): Promise<number[]> {
  if (!employee.advisorId && employee.accountType === ACCOUNT_TYPES.B2C) return []

  const activeMembers = await User.query()
    .where('organizationId', employee.organizationId)
    .whereNull('disabledAt')
    .whereNull('deletedAt')
    .where((query) => {
      query.where('role', USERS_ROLES.ADMIN)
      if (employee.advisorId) query.orWhere('id', employee.advisorId)
    })
    .select('id', 'role')
    .orderBy('id')

  const advisor = activeMembers.find(
    ({ id, role }) => id === employee.advisorId && isConseillerDashboardRole(role)
  )
  if (advisor) return [advisor.id]
  return activeMembers.filter(({ role }) => role === USERS_ROLES.ADMIN).map(({ id }) => id)
}

/**
 * Notifications de l'équipe sur l'avancement d'un candidat (#221). Id du
 * candidat et lien vers la fiche, jamais son nom ni son e-mail : la
 * notification part aussi par e-mail, hors de portée de `candidate:purge`.
 */
@inject()
export class TeamNotificationsService {
  constructor(private notifications: NotificationService) {}

  async exerciseCompleted(employee: TeamRecipientEmployee, exerciseType: string): Promise<void> {
    await this.notifyTeam(employee, {
      type: NOTIFICATION_TYPES.EXERCISE_COMPLETED,
      title: `Exercice terminé — candidat #${employee.id}`,
      body: `L'exercice « ${getExerciseTitle(exerciseType)} » vient d'être complété.`,
      meta: {
        employeeId: employee.id,
        exerciseType,
        href: NOTIFICATION_LINKS.exercise_completed.team(employee.id),
      },
    })
  }

  async analysisReady(
    employee: TeamRecipientEmployee,
    result: Pick<ExerciseResult, 'id' | 'type'>
  ): Promise<void> {
    await this.notifyTeam(employee, {
      type: NOTIFICATION_TYPES.AI_SYNTHESIS_READY,
      title: `Analyse IA disponible — candidat #${employee.id}`,
      body: `L'analyse de l'exercice « ${getExerciseTitle(result.type)} » est prête.`,
      meta: {
        exerciseResultId: result.id,
        employeeId: employee.id,
        exerciseType: result.type,
        href: NOTIFICATION_LINKS.ai_synthesis_ready.team(employee.id, result.type),
      },
    })
  }

  /**
   * Export PDF prêt : le demandeur, plus l'équipe de la fiche quand c'est le
   * candidat qui l'a demandé. Fiche réassignée entre-temps : le demandeur n'y a
   * plus accès (#230), c'est l'équipe actuelle qui est prévenue. Le candidat
   * n'est prévenu que s'il peut encore voir sa synthèse (#222), sinon le lien ne mènerait à rien. Le nom du
   * fichier porte celui du candidat : il reste hors de la notification.
   */
  async pdfExportReady(
    employee: TeamRecipientEmployee & Pick<Employee, 'userId'>,
    pdfExport: Pick<PdfExport, 'id' | 'userId'>,
    { candidateCanView }: { candidateCanView: boolean }
  ): Promise<void> {
    const requestedByCandidate = pdfExport.userId === employee.userId
    const meta = { pdfExportId: pdfExport.id, employeeId: employee.id }
    const teamInput = {
      type: NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED,
      title: `Export PDF prêt — candidat #${employee.id}`,
      body: 'L’export PDF de la synthèse est disponible au téléchargement.',
      meta: { ...meta, href: NOTIFICATION_LINKS.pdf_export_completed.team(employee.id) },
    }
    if (!requestedByCandidate && !(await canReach(pdfExport.userId, employee.id))) {
      await this.notifyTeam(employee, teamInput)
      return
    }
    if (!requestedByCandidate) {
      await this.notifications.notify({ userId: pdfExport.userId, ...teamInput })
      return
    }

    await settleAll([
      ...(candidateCanView
        ? [
            this.notifications.notify({
              userId: pdfExport.userId,
              type: NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED,
              title: 'Votre export PDF est prêt',
              body: 'Votre synthèse est disponible au téléchargement.',
              meta: { ...meta, href: NOTIFICATION_LINKS.pdf_export_completed.candidate() },
            }),
          ]
        : []),
      this.notifyTeam(employee, teamInput),
    ])
  }

  private async notifyTeam(
    employee: TeamRecipientEmployee,
    input: Omit<NotifyInput, 'userId'>
  ): Promise<void> {
    const recipients = await teamRecipientIds(employee)
    await settleAll(recipients.map((userId) => this.notifications.notify({ userId, ...input })))
  }
}

/** La fiche est-elle dans le périmètre actuel de ce membre ? Sinon le lien donnerait une 404. */
async function canReach(memberId: number, employeeId: number): Promise<boolean> {
  const member = await User.find(memberId)
  if (!member) return false
  const employee = await Employee.query()
    .select('id')
    .where('id', employeeId)
    .where(teamEmployeeScope(member))
    .first()
  return employee !== null
}

/** Un destinataire en échec n'empêche pas de notifier les autres ; la première erreur remonte ensuite. */
async function settleAll(deliveries: Promise<unknown>[]): Promise<void> {
  const outcomes = await Promise.allSettled(deliveries)
  const failure = outcomes.find((outcome) => outcome.status === 'rejected')
  if (failure) throw failure.reason
}
