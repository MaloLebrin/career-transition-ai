import type { NotificationStatus, NotificationType } from '#shared/constants/notifications'

/** Notification transmise au navigateur (prop partagée et canal Transmit). */
export type SerializedNotification = {
  id: number
  type: NotificationType
  status: NotificationStatus
  title: string
  body: string | null
  meta: Record<string, unknown> | null
  readAt: string | null
  createdAt: string
}
