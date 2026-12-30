export const EMPLOYEES_STATUS = {
  ACTIVE: 'active',
  COMPLETED: 'completed',
  ON_HOLD: 'on-hold',
  ARCHIVED: 'archived',
  ONBOARDING: 'onboarding',
} as const

export type EmployeeStatus = (typeof EMPLOYEES_STATUS)[keyof typeof EMPLOYEES_STATUS]

export const employeeStatusValues = Object.values(EMPLOYEES_STATUS)

/** Filtres de la liste des candidats qui regroupent plusieurs statuts (#220). */
export const EMPLOYEE_STATUS_FILTERS = {
  /** Toutes les fiches sauf les archivées : périmètre de l'accueil conseiller. */
  UNARCHIVED: 'unarchived',
} as const

export type EmployeeStatusFilter =
  | EmployeeStatus
  | (typeof EMPLOYEE_STATUS_FILTERS)[keyof typeof EMPLOYEE_STATUS_FILTERS]

export const employeeStatusFilterValues: EmployeeStatusFilter[] = [
  ...employeeStatusValues,
  ...Object.values(EMPLOYEE_STATUS_FILTERS),
]

/** Filtre de la liste de l'admin du cabinet selon le conseiller de la fiche (#230). */
export const EMPLOYEE_ADVISOR_FILTERS = {
  /** Candidats dont l'admin est lui-même le conseiller. */
  MINE: 'mine',
  /** Aucun conseiller, ou un conseiller qui n'est plus actif : à assigner. */
  UNASSIGNED: 'unassigned',
} as const

export type EmployeeAdvisorFilter =
  (typeof EMPLOYEE_ADVISOR_FILTERS)[keyof typeof EMPLOYEE_ADVISOR_FILTERS]

export const employeeAdvisorFilterValues = Object.values(EMPLOYEE_ADVISOR_FILTERS)

/** Assignation d'une fiche à un membre du cabinet, réservée à l'admin (#230). */
export const employeeAdvisorPath = (employeeId: number | string) =>
  `/dashboard/conseiller/employees/${employeeId}/advisor`

export const EMPLOYEE_STATUS_TRANSLATIONS: Record<EmployeeStatus, string> = {
  [EMPLOYEES_STATUS.ACTIVE]: 'Actif',
  [EMPLOYEES_STATUS.ONBOARDING]: 'Onboarding',
  [EMPLOYEES_STATUS.ON_HOLD]: 'En pause',
  [EMPLOYEES_STATUS.COMPLETED]: 'Terminé',
  [EMPLOYEES_STATUS.ARCHIVED]: 'Archivé',
}
