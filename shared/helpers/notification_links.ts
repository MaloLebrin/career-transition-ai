import { BILLING_ADMIN_PATHS, BILLING_PATHS } from '#shared/constants/billing'
import { CHAT_PATHS } from '#shared/constants/chat'
import { EXPERT_REQUEST_PATHS } from '#shared/constants/expert_request'
import {
  NOTIFICATION_TYPES,
  type NotificationAudience,
  type NotificationType,
} from '#shared/constants/notifications'
import { SUPER_ADMIN_PATHS } from '#shared/constants/super_admin'
import { candidateExerciseResultPath } from '#shared/helpers/exercises'

const candidateStep = (stepId: number) => `/dashboard/candidat/steps/${stepId}`
/** Étape verrouillée ou supprimée : sa page répond 404, l'accueil affiche la feuille de route (#218, #237). */
const candidateAppointment = (stepId: number, opensStep = true) =>
  opensStep ? candidateStep(stepId) : '/dashboard/candidat'
const candidateSynthesis = () => '/dashboard/candidat/synthesis'
const teamEmployee = (employeeId: number) => `/dashboard/conseiller/employees/${employeeId}`
const teamStep = (employeeId: number, stepId: number) =>
  `${teamEmployee(employeeId)}/steps/${stepId}`

/**
 * Un type de notification = un lien par espace destinataire (#221), source
 * unique de `meta.href`. Un nouveau type sans lien ne compile pas ; la garde
 * `tests/unit/hygiene/notification_links.spec.ts` vérifie que chaque lien mène
 * à une route GET de l'espace de son destinataire.
 */
export const NOTIFICATION_LINKS = {
  [NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED]: {
    candidate: candidateSynthesis,
    team: (employeeId: number) => `${teamEmployee(employeeId)}/synthesis`,
  },
  [NOTIFICATION_TYPES.EXERCISE_COMPLETED]: { team: teamEmployee },
  [NOTIFICATION_TYPES.AI_SYNTHESIS_READY]: {
    team: (employeeId: number, exerciseType: string) =>
      `${teamEmployee(employeeId)}/exercises/results/${exerciseType}`,
  },
  [NOTIFICATION_TYPES.STEP_UNLOCKED]: { candidate: candidateStep },
  [NOTIFICATION_TYPES.APPOINTMENT_SCHEDULED]: { candidate: candidateAppointment, team: teamStep },
  [NOTIFICATION_TYPES.APPOINTMENT_RESCHEDULED]: { candidate: candidateAppointment, team: teamStep },
  // L'étape a pu être supprimée : l'équipe arrive sur la fiche.
  [NOTIFICATION_TYPES.APPOINTMENT_CANCELLED]: {
    candidate: candidateAppointment,
    team: teamEmployee,
  },
  [NOTIFICATION_TYPES.APPOINTMENT_REMINDER]: { candidate: candidateAppointment },
  [NOTIFICATION_TYPES.SYNTHESIS_SHARED]: { candidate: candidateSynthesis },
  [NOTIFICATION_TYPES.DATA_ERASURE_REQUESTED]: {
    team: teamEmployee,
    super_admin: (organizationId: number, isB2c: boolean) =>
      isB2c ? BILLING_ADMIN_PATHS.b2c : SUPER_ADMIN_PATHS.organization(organizationId),
  },
  [NOTIFICATION_TYPES.AI_ANALYSIS_READY_CANDIDATE]: {
    candidate: candidateExerciseResultPath,
  },
  [NOTIFICATION_TYPES.RESULTS_UNLOCKED]: { candidate: () => '/dashboard/candidat' },
  [NOTIFICATION_TYPES.RESULTS_ACCESS_REVOKED]: { candidate: () => BILLING_PATHS.offer },
  [NOTIFICATION_TYPES.EXPERT_REQUEST_CREATED]: { super_admin: () => EXPERT_REQUEST_PATHS.admin },
  [NOTIFICATION_TYPES.EXPERT_ASSIGNED]: { candidate: () => '/dashboard/candidat' },
  [NOTIFICATION_TYPES.CANDIDATE_ASSIGNED]: { team: teamEmployee },
  [NOTIFICATION_TYPES.EXPERT_REQUEST_DECLINED]: { candidate: () => EXPERT_REQUEST_PATHS.page },
  [NOTIFICATION_TYPES.EXPERT_UNASSIGNED]: { candidate: () => EXPERT_REQUEST_PATHS.page },
  // L'ancien expert n'a plus accès à la fiche : le lien mène à la liste de ses candidats.
  [NOTIFICATION_TYPES.CANDIDATE_UNASSIGNED]: { team: () => '/dashboard/conseiller/employees' },
  [NOTIFICATION_TYPES.CHAT_MESSAGE_RECEIVED]: {
    candidate: () => CHAT_PATHS.candidate,
    team: (conversationId: number) => CHAT_PATHS.expertShow(conversationId),
  },
} satisfies Record<
  NotificationType,
  Partial<Record<NotificationAudience, (...args: never[]) => string>>
>

/**
 * Lien interne d'une notification (`meta.href`, #70), ou `null`.
 * Seuls les chemins du tableau de bord sont suivis : jamais d'URL externe ni
 * de chemin relatif au protocole (`//hote`) venus de la base.
 */
export function notificationHref(meta: Record<string, unknown> | null | undefined): string | null {
  const href = meta?.href
  if (typeof href !== 'string') return null
  if (!href.startsWith('/dashboard/') || href.startsWith('//')) return null
  return href
}
