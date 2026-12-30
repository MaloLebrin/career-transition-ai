import DomainException from '#exceptions/domain_exception'

/**
 * Erreurs métier des actions du conseiller sur une fiche candidat
 * (`#services/employees_service`).
 *
 * Elles étendent `DomainException` : `handler.ts` les traduit en flash +
 * redirect back sur une requête Inertia, en `{ message }` + statut sinon.
 */

/** Candidat absent ou hors du périmètre de l'équipe → 404, jamais 403. */
export class EmployeeNotFoundError extends DomainException {
  constructor(message: string = 'Candidat introuvable.') {
    super(message, { status: 404, code: 'E_EMPLOYEE_NOT_FOUND' })
  }
}

/** Renvoi d'invitation pour un candidat qui a déjà activé son compte → 409. */
export class EmployeeAlreadyOnboardedError extends DomainException {
  constructor(message: string = 'Ce candidat a déjà terminé son onboarding.') {
    super(message, { status: 409, code: 'E_EMPLOYEE_ALREADY_ONBOARDED' })
  }
}

export const EMPLOYEE_ARCHIVED_MESSAGES = {
  TEAM: 'Ce candidat est archivé : restaurez sa fiche avant de lui envoyer un lien.',
  SUPER_ADMIN:
    'Ce candidat est archivé : son cabinet doit restaurer sa fiche avant tout envoi de lien.',
} as const

/**
 * Invitation ou lien de mot de passe demandé par l'équipe ou le super admin pour
 * un candidat archivé (#213) → 409 : le lien serait refusé, il faut d'abord
 * restaurer la fiche.
 */
export class EmployeeArchivedError extends DomainException {
  constructor(message: string = EMPLOYEE_ARCHIVED_MESSAGES.TEAM) {
    super(message, { status: 409, code: 'E_EMPLOYEE_ARCHIVED' })
  }
}

export const EMPLOYEE_STATUS_LOCKED_MESSAGES = {
  ARCHIVED: 'Ce candidat est archivé : restaurez sa fiche avant de changer son statut.',
  ONBOARDING: 'Ce candidat n’a pas terminé son onboarding : son statut changera à ce moment-là.',
} as const

/** Statut de suivi demandé pour une fiche archivée ou en onboarding (#228) → 409. */
export class EmployeeStatusLockedError extends DomainException {
  constructor(message: string) {
    super(message, { status: 409, code: 'E_EMPLOYEE_STATUS_LOCKED' })
  }
}
