import {
  EMPLOYEE_TRACKING_STATUSES,
  EMPLOYEES_STATUS,
  type EmployeeStatus,
  type EmployeeTrackingStatus,
} from '#shared/constants/employee'

type Sheet = { status: EmployeeStatus; onboarded: boolean }

export function isTrackingStatus(status: EmployeeStatus): status is EmployeeTrackingStatus {
  return (EMPLOYEE_TRACKING_STATUSES as readonly EmployeeStatus[]).includes(status)
}

/** Le statut de suivi se change à la main une fois l'onboarding terminé, hors archives (#228). */
export function canChangeTrackingStatus({ status, onboarded }: Sheet): boolean {
  return onboarded && isTrackingStatus(status)
}

/**
 * Statut d'une fiche sortie des archives : celui d'avant l'archivage, ou `active`
 * s'il n'est pas connu (archivage antérieur à #228).
 */
export function restoredStatus(sheet: {
  onboarded: boolean
  statusBeforeArchive: EmployeeTrackingStatus | null
}): EmployeeTrackingStatus | typeof EMPLOYEES_STATUS.ONBOARDING {
  if (!sheet.onboarded) return EMPLOYEES_STATUS.ONBOARDING
  return sheet.statusBeforeArchive ?? EMPLOYEES_STATUS.ACTIVE
}
