import type { NotificationType } from '#shared/constants/notifications'

/** Notification à créer. `meta.href` est obligatoire : une notification mène toujours quelque part (#221). */
export type NotifyInput = {
  userId: number
  type: NotificationType
  title: string
  body?: string
  /** `href` : page du destinataire, prise dans `NOTIFICATION_LINKS` ; `employeeId` : ciblé par `candidate:purge`. */
  meta: Record<string, unknown> & { href: string }
}
