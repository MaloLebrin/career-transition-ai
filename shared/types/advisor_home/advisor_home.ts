import type { EmployeeStatus } from '#shared/constants/employee'
import type { UserRole } from '#shared/types/advisor/roles'

/**
 * Indicateurs de l'accueil conseiller, calculés en SQL (#176). **Définition de
 * référence de chaque compteur** (#220).
 *
 * Périmètre commun : fiches suivies (`followedEmployeesScope` : les siennes pour un
 * conseiller, tout le cabinet pour un admin), ni supprimées ni archivées.
 */
export interface AdvisorHomeStats {
  /** « Actifs » : fiches au statut `active` (onboarding terminé) ; liste filtrée sur « Actif ». */
  totalActive: number
  /** « En attente d'onboarding » : fiches au statut `onboarding` ; liste filtrée sur « Onboarding ». */
  pendingOnboarding: number
  /** « Prochains RDV » : rendez-vous `scheduled` dont la date est à venir. */
  upcomingCount: number
  /**
   * « Étapes ce mois-ci » : étapes validées dont la date de validation (`completed_at`)
   * est dans le mois civil en cours, heure de Paris (`startOfAppMonth`).
   */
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
  /** Fiches suivies non archivées : total de la liste `ADVISOR_UNARCHIVED_EMPLOYEES_PATH`. */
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
  /** Fiches suivies non archivées : total de la liste `ADVISOR_UNARCHIVED_EMPLOYEES_PATH`. */
  total: number
}

/** Membre d'équipe pour qui l'accueil et la barre latérale sont calculés (entrée du service). */
export interface AdvisorHomeViewer {
  id: number
  role: UserRole
  organizationId: number
}
