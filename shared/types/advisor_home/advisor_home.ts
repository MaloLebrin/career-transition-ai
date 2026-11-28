import type { EmployeeStatus } from '#shared/constants/employee'
import type { UserRole } from '#shared/types/advisor/roles'

/** Indicateurs de l'accueil conseiller, calculés en SQL (#176). */
export interface AdvisorHomeStats {
  totalActive: number
  pendingOnboarding: number
  upcomingCount: number
  completedStepsThisMonth: number
}

/** Une fiche de « Vue des accompagnements ». */
export interface AccompanimentProgress {
  employeeId: number
  name: string
  email: string
  status: EmployeeStatus
  onboarded: boolean
  targetRole: string | null
  completedSteps: number
  totalSteps: number
  progressPercent: number
  nextAppointment: {
    stepId: number
    title: string | null
    scheduledAt: string
  } | null
}

/** Un des prochains rendez-vous de l'accueil. */
export interface UpcomingAppointment {
  stepId: number
  employeeId: number
  employeeName: string
  title: string | null
  scheduledAt: string
  locationOrLink: string | null
}

/** Props de `dashboard/conseiller/home/Home`. */
export interface AdvisorHomeProps {
  stats: AdvisorHomeStats
  /** Au plus `ADVISOR_HOME_LIMITS.ACCOMPANIMENTS` fiches, actives d'abord puis par nom. */
  accompaniments: AccompanimentProgress[]
  /** Nombre total de fiches suivies (lien « Voir les N candidats » au-delà de la borne). */
  accompanimentsTotal: number
  upcomingAppointments: UpcomingAppointment[]
}

/** Entrée de la barre latérale du conseiller : jamais d'e-mail ni de note privée. */
export interface SidebarEmployee {
  id: number
  name: string
  onboarded: boolean
}

/** Prop partagée `sidebarEmployees` (rôles de l'espace conseiller seulement). */
export interface SidebarEmployees {
  /** Au plus `ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES` fiches, par nom. */
  items: SidebarEmployee[]
  /** Nombre total de fiches du périmètre. */
  total: number
}

/** Membre d'équipe pour qui l'accueil et la barre latérale sont calculés (entrée du service). */
export interface AdvisorHomeViewer {
  id: number
  role: UserRole
  organizationId: number
}
