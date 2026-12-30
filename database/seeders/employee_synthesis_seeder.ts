import Employee from '#models/employee'
import EmployeeSynthesis, { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import Notification from '#models/notification'
import Organization from '#models/organization'
import User from '#models/user'
import {
  NOTIFICATION_STATUSES,
  NOTIFICATION_TYPES,
  NotificationStatus,
  NotificationType,
} from '#shared/constants/notifications'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { getExerciseTitle } from '#shared/helpers/exercises'
import { NOTIFICATION_LINKS } from '#shared/helpers/notification_links'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { BaseSeeder } from '@adonisjs/lucid/seeders'
import { DateTime } from 'luxon'

export default class EmployeeSynthesisSeeder extends BaseSeeder {
  async run() {
    const org = await Organization.findBy('slug', 'ftc-paris')
    if (!org) return

    const advisor = await User.query()
      .where('role', USERS_ROLES.ADVISOR)
      .where('organizationId', org.id)
      .first()
    if (!advisor) return

    const admin = await User.findBy('email', 'admin@ftc.fr')
    const expert = await User.findBy('email', 'expert@ftc.fr')

    const synthesisData: Record<
      string,
      { expertCommentsShared: string | null; expertNotesInternal: string | null }
    > = {
      'h.duboc@example.fr': {
        expertCommentsShared:
          "Hubert, votre expérience de création et de gestion de la filiale européenne de resqme démontre une maîtrise complète des dimensions opérationnelles, commerciales et managériales d'une direction. Ce bilan confirme votre légitimité pour des postes de direction générale ou de développement dans des PME à dimension internationale.",
        expertNotesInternal:
          "Profil atypique mais très solide : rare combinaison direction commerciale + création de structure + management. Point de vigilance : secteur très spécialisé (sécurité routière), à élargir le positionnement. Explorer les passerelles vers la direction opérationnelle dans d'autres secteurs industriels B2B.",
      },
      'm.lebrin@example.fr': {
        expertCommentsShared:
          'Malo, votre reconversion vers le développement web, combinée à votre formation en psychologie sociale, constitue un profil différenciant pour des rôles alliant technique et accompagnement humain. Ce bilan identifie des pistes de valorisation de cette double compétence.',
        expertNotesInternal:
          'Double compétence tech/RH à valoriser davantage. Envisager des postes Product Manager ou Tech Lead RH. Travailler la synthèse du discours pour le marché.',
      },
    }

    const employees = await Employee.query().where('organizationId', org.id)
    for (const employee of employees) {
      const shouldShare = employee.onboarded
      const specific = synthesisData[employee.email ?? '']
      const sharedBy = employee.advisorId === expert?.id ? expert : advisor

      await EmployeeSynthesis.updateOrCreate(
        { organizationId: org.id, employeeId: employee.id },
        {
          organizationId: org.id,
          employeeId: employee.id,
          shareStatus: shouldShare
            ? EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED
            : EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
          sharedAt: shouldShare ? DateTime.now() : null,
          sharedByUserId: shouldShare ? sharedBy.id : null,
          expertCommentsShared: shouldShare
            ? (specific?.expertCommentsShared ??
              'Message au talent : voici la synthèse de ton dossier.')
            : null,
          expertNotesInternal:
            specific?.expertNotesInternal ??
            'Prépa entretien (interne) : hypothèses et points à creuser.',
          executiveSummaryOverride: null,
        }
      )
    }

    // ----- Notifications d'exemple -----
    const hubertEmployee = employees.find((e) => e.email === 'h.duboc@example.fr')
    const maloEmployee = employees.find((e) => e.email === 'm.lebrin@example.fr')

    type NotifRow = {
      userId: number
      type: NotificationType
      status: NotificationStatus
      title: string
      body: string
      meta: Record<string, unknown>
      readAt: DateTime | null
    }

    const notifRows: NotifRow[] = []

    // Mêmes textes et liens que `TeamNotificationsService` : id du candidat, jamais son nom (#221).
    const exerciseCompleted = (employeeId: number, exerciseType: string) => ({
      type: NOTIFICATION_TYPES.EXERCISE_COMPLETED,
      title: `Exercice terminé — candidat #${employeeId}`,
      body: `L'exercice « ${getExerciseTitle(exerciseType)} » vient d'être complété.`,
      meta: {
        employeeId,
        exerciseType,
        href: NOTIFICATION_LINKS.exercise_completed.team(employeeId),
      },
    })
    const analysisReady = (employeeId: number, exerciseType: string) => ({
      type: NOTIFICATION_TYPES.AI_SYNTHESIS_READY,
      title: `Analyse IA disponible — candidat #${employeeId}`,
      body: `L'analyse de l'exercice « ${getExerciseTitle(exerciseType)} » est prête.`,
      meta: {
        employeeId,
        exerciseType,
        href: NOTIFICATION_LINKS.ai_synthesis_ready.team(employeeId, exerciseType),
      },
    })
    const pdfReady = (employeeId: number) => ({
      type: NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED,
      title: `Export PDF prêt — candidat #${employeeId}`,
      body: 'L’export PDF de la synthèse est disponible au téléchargement.',
      meta: { employeeId, href: NOTIFICATION_LINKS.pdf_export_completed.team(employeeId) },
    })
    const unread = { status: NOTIFICATION_STATUSES.UNREAD, readAt: null }
    const read = (hours: number) => ({
      status: NOTIFICATION_STATUSES.READ,
      readAt: DateTime.now().minus({ hours }),
    })

    if (hubertEmployee) {
      const { id } = hubertEmployee
      notifRows.push(
        {
          userId: advisor.id,
          ...exerciseCompleted(id, EXERCICE_RESULTS_TYPES.MOTIVATION),
          ...unread,
        },
        { userId: advisor.id, ...pdfReady(id), ...read(24) }
      )
      if (admin) notifRows.push({ userId: admin.id, ...pdfReady(id), ...unread })
    }
    if (maloEmployee) {
      const { id } = maloEmployee
      notifRows.push({
        userId: advisor.id,
        ...analysisReady(id, EXERCICE_RESULTS_TYPES.VALUES),
        ...read(2),
      })
      if (admin) {
        notifRows.push({
          userId: admin.id,
          ...exerciseCompleted(id, EXERCICE_RESULTS_TYPES.VALUES),
          ...read(5),
        })
      }
    }

    for (const row of notifRows) {
      const exists = await Notification.query()
        .where('userId', row.userId)
        .where('type', row.type)
        .where('title', row.title)
        .first()
      if (!exists) {
        await Notification.create(row)
      }
    }
  }
}
