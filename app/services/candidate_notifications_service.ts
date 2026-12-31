import type Employee from '#models/employee'
import Notification from '#models/notification'
import type ExerciseResult from '#models/exercise_result'
import type ExpertRequest from '#models/expert_request'
import type SupportPlanStep from '#models/support_plan_step'
import User from '#models/user'
import { NotificationService } from '#services/notification_service'
import { teamRecipientIds } from '#services/team_notifications_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { isB2cAccount } from '#shared/helpers/b2c_access'
import { NOTIFICATION_STATUSES, NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { formatDateTimeFR } from '#shared/helpers/date'
import { getExerciseTitle } from '#shared/helpers/exercises'
import { NOTIFICATION_LINKS } from '#shared/helpers/notification_links'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { inject } from '@adonisjs/core'
import type { DateTime } from 'luxon'

/** Date et heure du rendez-vous, à l'heure de Paris. */
const formatAppointment = (date: DateTime) => formatDateTimeFR(date.toISO() ?? undefined)

/** Titre et lieu du rendez-vous, s'ils sont renseignés. */
const appointmentDetails = (step: SupportPlanStep): string[] =>
  [
    step.title && `Rendez-vous : ${step.title}`,
    step.locationOrLink && `Lieu ou lien : ${step.locationOrLink}`,
  ].filter((line) => typeof line === 'string' && line !== '') as string[]

/**
 * Notifications liées au parcours du candidat (#70) : étape débloquée,
 * rendez-vous (planifié, déplacé, annulé, rappel de la veille), synthèse partagée, et demande d'effacement RGPD
 * adressée à l'équipe.
 *
 * Un candidat sans compte (`employees.user_id` nul, invitation non acceptée)
 * n'est pas notifié. Les notifications de l'équipe ne portent que l'id du
 * candidat : elles survivent à `candidate:purge`, qui ne doit rien laisser
 * d'identifiant derrière lui.
 */
@inject()
export class CandidateNotificationsService {
  constructor(private notifications: NotificationService) {}

  async stepUnlocked(employee: Employee, step: SupportPlanStep): Promise<void> {
    if (!employee.userId) return
    const author = isB2cAccount(employee.accountType) ? 'expert' : 'conseiller'
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.STEP_UNLOCKED,
      title: step.title ? `Nouvelle étape disponible : ${step.title}` : 'Nouvelle étape disponible',
      body: `Votre ${author} a débloqué une étape de votre parcours.`,
      meta: { stepId: step.id, href: NOTIFICATION_LINKS.step_unlocked.candidate(step.id) },
    })
  }

  async appointmentScheduled(employee: Employee, step: SupportPlanStep): Promise<void> {
    if (!employee.userId || !step.scheduledAt) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.APPOINTMENT_SCHEDULED,
      title: `Rendez-vous planifié le ${formatAppointment(step.scheduledAt)}`,
      body: appointmentDetails(step).join('\n') || undefined,
      meta: {
        stepId: step.id,
        scheduledAt: step.scheduledAt.toISO(),
        href: NOTIFICATION_LINKS.appointment_scheduled.candidate(step.id, !step.isLocked),
      },
    })
  }

  /** Nouvel horaire d'un rendez-vous déjà annoncé (#237). */
  async appointmentRescheduled(
    employee: Employee,
    step: SupportPlanStep,
    previous: DateTime
  ): Promise<void> {
    if (!employee.userId || !step.scheduledAt) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.APPOINTMENT_RESCHEDULED,
      title: `Rendez-vous déplacé au ${formatAppointment(step.scheduledAt)}`,
      body: [`Il était prévu le ${formatAppointment(previous)}.`, ...appointmentDetails(step)].join(
        '\n'
      ),
      meta: {
        stepId: step.id,
        scheduledAt: step.scheduledAt.toISO(),
        href: NOTIFICATION_LINKS.appointment_rescheduled.candidate(step.id, !step.isLocked),
      },
    })
  }

  /**
   * Rendez-vous qui n'aura pas lieu : annulé, date retirée ou étape supprimée
   * (`opensStep: false`, il n'y a plus de page à ouvrir) (#237).
   */
  async appointmentCancelled(
    employee: Employee,
    step: SupportPlanStep,
    { cancelled, opensStep }: { cancelled: DateTime; opensStep: boolean }
  ): Promise<void> {
    if (!employee.userId) return
    const author = isB2cAccount(employee.accountType) ? 'expert' : 'conseiller'
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.APPOINTMENT_CANCELLED,
      title: `Rendez-vous du ${formatAppointment(cancelled)} annulé`,
      body: `Ce rendez-vous n’aura pas lieu. Votre ${author} vous proposera une autre date si besoin.`,
      meta: {
        stepId: step.id,
        scheduledAt: cancelled.toISO(),
        href: NOTIFICATION_LINKS.appointment_cancelled.candidate(step.id, opensStep),
      },
    })
  }

  /**
   * Rappel de la veille (#237) : l'heure seulement, ni titre, ni consigne, ni lien
   * de l'étape. Rend `false` si le compte n'a rien reçu (désactivé, archivé).
   */
  async appointmentReminder(employee: Employee, step: SupportPlanStep): Promise<boolean> {
    if (!employee.userId || !step.scheduledAt) return false
    const sent = await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.APPOINTMENT_REMINDER,
      title: `Rappel : rendez-vous le ${formatAppointment(step.scheduledAt)}`,
      body: 'Les informations pratiques sont dans votre espace.',
      meta: {
        stepId: step.id,
        scheduledAt: step.scheduledAt.toISO(),
        href: NOTIFICATION_LINKS.appointment_reminder.candidate(step.id, !step.isLocked),
      },
    })
    return sent !== null
  }

  async synthesisShared(employee: Employee): Promise<void> {
    if (!employee.userId) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.SYNTHESIS_SHARED,
      title: 'Votre synthèse est disponible',
      body: 'Votre expert a partagé votre synthèse de parcours.',
      meta: { href: NOTIFICATION_LINKS.synthesis_shared.candidate() },
    })
  }

  /**
   * Analyse IA d'un exercice prête, à lire sur la page de son résultat (#236).
   * L'appelant vérifie que le candidat y a accès
   * (`ExerciseAccessService.canReadAnalysis`, #221).
   */
  async aiAnalysisReady(employee: Employee, result: ExerciseResult): Promise<void> {
    if (!employee.userId) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.AI_ANALYSIS_READY_CANDIDATE,
      title: 'Votre analyse IA est disponible',
      body: `L'analyse de votre exercice « ${getExerciseTitle(result.type)} » est prête.`,
      meta: {
        exerciseResultId: result.id,
        exerciseType: result.type,
        href: NOTIFICATION_LINKS.ai_analysis_ready_candidate.candidate(result.type),
      },
    })
  }

  /**
   * Forfait réglé (webhook ou réconciliation, #104) ou octroi manuel (#107) :
   * le particulier est prévenu que tout son parcours est ouvert.
   */
  async resultsUnlocked(employee: Employee): Promise<void> {
    if (!employee.userId || employee.accountType !== ACCOUNT_TYPES.B2C) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.RESULTS_UNLOCKED,
      title: 'Vos résultats sont débloqués',
      body: 'Tous les exercices, vos résultats, vos analyses et votre synthèse sont désormais accessibles.',
      meta: { employeeId: employee.id, href: NOTIFICATION_LINKS.results_unlocked.candidate() },
    })
  }

  /** Remboursement Stripe (#104) ou révocation par un super admin (#107). */
  async resultsAccessRevoked(employee: Employee): Promise<void> {
    if (!employee.userId || employee.accountType !== ACCOUNT_TYPES.B2C) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.RESULTS_ACCESS_REVOKED,
      title: 'Votre accès aux résultats a été retiré',
      body: 'Les exercices gratuits restent disponibles. Contactez-nous si vous pensez qu’il s’agit d’une erreur.',
      meta: {
        employeeId: employee.id,
        href: NOTIFICATION_LINKS.results_access_revoked.candidate(),
      },
    })
  }

  /**
   * Demande d'accompagnement d'un particulier (#103) : prévient les super
   * admins, qui assignent un expert depuis le back-office (#105). Id du
   * candidat seulement, jamais son nom.
   */
  async expertRequested(employee: Employee, request: ExpertRequest): Promise<void> {
    const superAdmins = await User.query()
      .where('role', USERS_ROLES.SUPER_ADMIN)
      .whereNull('deletedAt')
      .select('id')

    for (const admin of superAdmins) {
      await this.notifications.notify({
        userId: admin.id,
        type: NOTIFICATION_TYPES.EXPERT_REQUEST_CREATED,
        title: `Demande d'accompagnement — candidat #${employee.id}`,
        body: 'Un particulier au forfait demande un expert : à assigner depuis le back-office.',
        meta: {
          employeeId: employee.id,
          expertRequestId: request.id,
          href: NOTIFICATION_LINKS.expert_request_created.super_admin(),
        },
      })
    }
  }

  /** Expert assigné (#105) : le particulier connaît désormais son interlocuteur. */
  async expertAssigned(employee: Employee, expert: User): Promise<void> {
    if (!employee.userId) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.EXPERT_ASSIGNED,
      title: `Votre expert : ${expert.name}`,
      body: 'Il suit désormais votre parcours et peut vous proposer des étapes et des notes.',
      meta: {
        employeeId: employee.id,
        expertUserId: expert.id,
        href: NOTIFICATION_LINKS.expert_assigned.candidate(),
      },
    })
  }

  /** Nouveau candidat pour l'expert interne (#105) : id du candidat seulement, jamais son nom. */
  async candidateAssigned(expert: User, employee: Employee): Promise<void> {
    await this.notifications.notify({
      userId: expert.id,
      type: NOTIFICATION_TYPES.CANDIDATE_ASSIGNED,
      title: 'Nouveau candidat à accompagner',
      body: `Un particulier vous a été assigné (candidat #${employee.id}) : retrouvez-le dans vos candidats.`,
      meta: {
        employeeId: employee.id,
        href: NOTIFICATION_LINKS.candidate_assigned.team(employee.id),
      },
    })
  }

  /** Expert retiré (#236) : le particulier peut en redemander un, ses contenus sont conservés. */
  async expertUnassigned(employee: Employee): Promise<void> {
    if (!employee.userId) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.EXPERT_UNASSIGNED,
      title: 'Votre expert ne suit plus votre parcours',
      body: 'Vos résultats et vos échanges sont conservés. Vous pouvez demander un nouvel expert.',
      meta: {
        employeeId: employee.id,
        href: NOTIFICATION_LINKS.expert_unassigned.candidate(),
      },
    })
  }

  /** Ancien expert dessaisi (#236) : id du candidat seulement, jamais son nom. */
  async candidateUnassigned(formerExpertId: number, employee: Employee): Promise<void> {
    await this.notifications.notify({
      userId: formerExpertId,
      type: NOTIFICATION_TYPES.CANDIDATE_UNASSIGNED,
      title: 'Un candidat ne vous est plus confié',
      body: `Le candidat #${employee.id} a été retiré de votre suivi : sa fiche et ses messages ne vous sont plus accessibles.`,
      meta: {
        employeeId: employee.id,
        href: NOTIFICATION_LINKS.candidate_unassigned.team(),
      },
    })
  }

  /** Demande refusée (#105) : motif transmis, nouvelle demande possible. */
  async expertRequestDeclined(employee: Employee, reason: string): Promise<void> {
    if (!employee.userId) return
    await this.notifications.notify({
      userId: employee.userId,
      type: NOTIFICATION_TYPES.EXPERT_REQUEST_DECLINED,
      title: 'Votre demande d’accompagnement n’a pas pu aboutir',
      body: `${reason} Vous pouvez déposer une nouvelle demande.`,
      meta: {
        employeeId: employee.id,
        href: NOTIFICATION_LINKS.expert_request_declined.candidate(),
      },
    })
  }

  /**
   * Nouveau message du chat (candidat ↔ expert). Une seule notification non
   * lue par destinataire et par conversation : tant qu'elle n'est pas lue, les
   * messages suivants n'en créent pas (ni e-mail, ni bruit). Côté équipe, id du
   * candidat seulement, jamais son nom.
   */
  async chatMessageReceived(input: {
    recipientUserId: number
    conversationId: number
    employeeId: number
    audience: 'candidate' | 'team'
  }): Promise<void> {
    const pending = await Notification.query()
      .where('userId', input.recipientUserId)
      .where('type', NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED)
      .where('status', NOTIFICATION_STATUSES.UNREAD)
      .whereRaw("meta->>'conversationId' = ?", [String(input.conversationId)])
      .first()
    if (pending) return

    const forTeam = input.audience === 'team'
    await this.notifications.notify({
      userId: input.recipientUserId,
      type: NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED,
      title: forTeam
        ? `Nouveau message — candidat #${input.employeeId}`
        : 'Nouveau message de votre expert',
      body: forTeam
        ? 'Un candidat vous a écrit dans la messagerie.'
        : 'Votre expert vous a répondu dans la messagerie.',
      meta: {
        conversationId: input.conversationId,
        employeeId: input.employeeId,
        href: forTeam
          ? NOTIFICATION_LINKS.chat_message_received.team(input.conversationId)
          : NOTIFICATION_LINKS.chat_message_received.candidate(),
      },
    })
  }

  /**
   * Demande d'effacement : les super admins reçoivent la procédure (eux seuls
   * lancent `candidate:purge`, docs/RGPD.md) ; l'équipe de la fiche est
   * informée, sans commande qu'elle ne peut pas exécuter (#221).
   */
  async erasureRequested(employee: Employee): Promise<void> {
    const superAdmins = await User.query()
      .where('role', USERS_ROLES.SUPER_ADMIN)
      .whereNull('deletedAt')
      .select('id')
    const superAdminIds = superAdmins.map((user) => user.id)
    const team = await teamRecipientIds(employee)
    const teamIds = team.filter((id) => !superAdminIds.includes(id))
    const links = NOTIFICATION_LINKS.data_erasure_requested
    const title = `Demande d'effacement des données — candidat #${employee.id}`

    const superAdminHref = links.super_admin(
      employee.organizationId,
      employee.accountType === ACCOUNT_TYPES.B2C
    )
    for (const userId of superAdminIds) {
      await this.notifications.notify({
        userId,
        type: NOTIFICATION_TYPES.DATA_ERASURE_REQUESTED,
        title,
        body: `À traiter sous un mois : procédure d'effacement de docs/RGPD.md (node ace candidate:purge ${employee.id}).`,
        meta: { employeeId: employee.id, href: superAdminHref },
      })
    }
    for (const userId of teamIds) {
      await this.notifications.notify({
        userId,
        type: NOTIFICATION_TYPES.DATA_ERASURE_REQUESTED,
        title,
        body: 'Ce candidat demande la suppression de ses données. L’administrateur de la plateforme traite la demande sous un mois : récupérez d’ici là ce que vous devez conserver.',
        meta: { employeeId: employee.id, href: links.team(employee.id) },
      })
    }
  }
}
