import { EMPLOYEE_STATUS_FILTERS } from '#shared/constants/employee'

/**
 * Bornes de l'espace conseiller (#176) : l'accueil et la barre latérale ne
 * chargent jamais toutes les fiches d'un cabinet. Au-delà, un lien mène à la
 * liste paginée des candidats (#75).
 */
export const ADVISOR_HOME_LIMITS = {
  /** Fiches détaillées dans « Vue des accompagnements ». */
  ACCOMPANIMENTS: 12,
  /** Prochains rendez-vous listés à droite de l'accueil. */
  UPCOMING_APPOINTMENTS: 10,
  /** Candidats listés dans la barre latérale du conseiller. */
  SIDEBAR_EMPLOYEES: 50,
} as const

/** Liste paginée des candidats du conseiller (#75), cible des liens « Voir tous ». */
export const ADVISOR_EMPLOYEES_PATH = '/dashboard/conseiller/employees'

/** Même liste sans les fiches archivées : périmètre de l'accueil (#220) et de la barre latérale (#213). */
export const ADVISOR_UNARCHIVED_EMPLOYEES_PATH = `${ADVISOR_EMPLOYEES_PATH}?status=${EMPLOYEE_STATUS_FILTERS.UNARCHIVED}`
