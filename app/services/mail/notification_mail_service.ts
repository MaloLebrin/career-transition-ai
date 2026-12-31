import type Notification from '#models/notification'
import type User from '#models/user'
import { MailService } from '#services/mail/mail_service'
import { resolveFromAddress } from '#services/mail/from_address'
import { NOTIFICATION_TYPES, type NotificationType } from '#shared/constants/notifications'
import { notificationHref } from '#shared/helpers/notification_links'
import { appUrl } from '#utils/app_url'
import { inject } from '@adonisjs/core'

const SUBJECT_BY_TYPE: Record<NotificationType, string> = {
  [NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED]: 'Votre export PDF est prêt',
  [NOTIFICATION_TYPES.EXERCISE_COMPLETED]: 'Un candidat a terminé un exercice',
  [NOTIFICATION_TYPES.AI_SYNTHESIS_READY]: 'Analyse IA disponible pour un candidat',
  [NOTIFICATION_TYPES.STEP_UNLOCKED]: 'Une nouvelle étape de votre parcours est disponible',
  [NOTIFICATION_TYPES.APPOINTMENT_SCHEDULED]: 'Un rendez-vous a été planifié',
  [NOTIFICATION_TYPES.APPOINTMENT_RESCHEDULED]: 'Votre rendez-vous a changé d’horaire',
  [NOTIFICATION_TYPES.APPOINTMENT_CANCELLED]: 'Votre rendez-vous est annulé',
  [NOTIFICATION_TYPES.APPOINTMENT_REMINDER]: 'Rappel de votre rendez-vous de demain',
  [NOTIFICATION_TYPES.SYNTHESIS_SHARED]: 'Votre synthèse est disponible',
  [NOTIFICATION_TYPES.DATA_ERASURE_REQUESTED]: 'Demande d’effacement de données à traiter',
  [NOTIFICATION_TYPES.AI_ANALYSIS_READY_CANDIDATE]: 'Votre analyse IA est disponible',
  [NOTIFICATION_TYPES.RESULTS_UNLOCKED]: 'Vos résultats sont débloqués',
  [NOTIFICATION_TYPES.RESULTS_ACCESS_REVOKED]: 'Votre accès aux résultats a été retiré',
  [NOTIFICATION_TYPES.EXPERT_REQUEST_CREATED]: 'Demande d’accompagnement par un expert à traiter',
  [NOTIFICATION_TYPES.EXPERT_ASSIGNED]: 'Votre expert vous accompagne',
  [NOTIFICATION_TYPES.CANDIDATE_ASSIGNED]: 'Nouveau candidat à accompagner',
  [NOTIFICATION_TYPES.EXPERT_UNASSIGNED]: 'Votre accompagnement évolue',
  [NOTIFICATION_TYPES.CANDIDATE_UNASSIGNED]: 'Un candidat ne vous est plus confié',
  [NOTIFICATION_TYPES.EXPERT_REQUEST_DECLINED]: 'Votre demande d’accompagnement',
  [NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED]: 'Nouveau message dans votre messagerie',
}

type NotificationWithUser = Notification & { user: User }

@inject()
export class NotificationMailService {
  constructor(private mail: MailService) {}

  async sendForNotification(notification: NotificationWithUser): Promise<void> {
    const subject = SUBJECT_BY_TYPE[notification.type] ?? notification.title
    const bodyLines = [notification.title]
    if (notification.body) bodyLines.push('', notification.body)

    const href = notificationHref(notification.meta)
    // Lien absolu depuis `APP_URL` ; une notification d'avant #221 n'en a pas.
    if (href) bodyLines.push('', `Ouvrir dans l'application : ${appUrl(href)}`)

    await this.mail.send({
      from: resolveFromAddress(),
      to: { email: notification.user.email, name: notification.user.name },
      subject,
      text: bodyLines.join('\n'),
      tags: ['notification', notification.type],
      metadata: {
        kind: 'notification',
        notificationId: notification.id,
        type: notification.type,
      },
    })
  }
}
