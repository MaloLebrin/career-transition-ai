import type { AccountType } from '#shared/constants/b2c'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { isB2cAccount } from '#shared/helpers/b2c_access'

/**
 * Archiver la fiche ferme-t-il l'espace du candidat (#213) ? Oui pour un
 * candidat suivi par un cabinet. Non pour un particulier : il peut avoir payé
 * son accès, qu'un archivage ne doit pas lui retirer.
 */
export function archiveClosesAccess(accountType: AccountType): boolean {
  return !isB2cAccount(accountType)
}

/** Espace fermé et notifications coupées : fiche archivée d'un candidat de cabinet. */
export function isAccessClosedByArchive(sheet: {
  status: string
  accountType: AccountType
}): boolean {
  return sheet.status === EMPLOYEES_STATUS.ARCHIVED && archiveClosesAccess(sheet.accountType)
}
