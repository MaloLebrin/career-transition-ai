import {
  isSenderAccountInScope,
  type SenderAccountRef,
} from '#shared/helpers/contact_request/sender_account'
import { USERS_ROLES } from '#shared/types/advisor/roles'

/**
 * Compte que le super admin gère depuis ses écrans (#229) : comptes des cabinets clients et
 * particuliers. Jamais un super admin, où qu'il soit rattaché, ni l'équipe interne.
 * Cible admise du lien de mot de passe et de la prise d'identité.
 */
export function isManagedBySuperAdmin(
  platformOrganizationId: number,
  account: SenderAccountRef
): boolean {
  return (
    account.role !== USERS_ROLES.SUPER_ADMIN &&
    isSenderAccountInScope(platformOrganizationId, account)
  )
}
