import DomainException from '#exceptions/domain_exception'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'

export const EMPLOYEE_ALREADY_EXISTS_MESSAGES = {
  ACTIVE: 'Un utilisateur avec cet email possède déjà un compte actif dans cette organisation.',
  PENDING:
    "Un candidat avec cet email existe déjà dans cette organisation. Renvoyez-lui le lien d'activation depuis sa fiche. Fiche absente de votre liste : elle est suivie par un collègue ou sans conseiller, voyez avec l’administrateur du cabinet.",
  ARCHIVED:
    'Un candidat avec cet email est archivé dans cette organisation. Restaurez sa fiche depuis la liste des candidats archivés. Fiche absente de votre liste : elle est suivie par un collègue ou sans conseiller, voyez avec l’administrateur du cabinet.',
} as const

/**
 * Levée à la création d'un candidat quand une fiche existe déjà pour cet email
 * (ou ce compte) dans l'organisation. `handler.ts` l'affiche sous le
 * champ e-mail du formulaire.
 */
export default class EmployeeAlreadyExistsException extends DomainException {
  constructor(existing: { onboarded: boolean; status?: string }) {
    super(messageFor(existing), {
      status: 409,
      code: 'E_EMPLOYEE_ALREADY_EXISTS',
      field: 'email',
    })
  }
}

/** Fiche archivée d'abord (#213) : le lien d'activation y serait refusé. */
function messageFor(existing: { onboarded: boolean; status?: string }): string {
  if (existing.status === EMPLOYEES_STATUS.ARCHIVED) {
    return EMPLOYEE_ALREADY_EXISTS_MESSAGES.ARCHIVED
  }
  return existing.onboarded
    ? EMPLOYEE_ALREADY_EXISTS_MESSAGES.ACTIVE
    : EMPLOYEE_ALREADY_EXISTS_MESSAGES.PENDING
}
