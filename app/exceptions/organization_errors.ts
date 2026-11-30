import DomainException from '#exceptions/domain_exception'

/**
 * Erreurs métier de la gestion des organisations par le super admin
 * (`#services/super_admin_organizations_service`).
 */

/** Organisation absente, ou organisation plateforme (hors périmètre) → 404. */
export class OrganizationNotFoundError extends DomainException {
  constructor(message: string = 'Organisation introuvable.') {
    super(message, { status: 404, code: 'E_ORGANIZATION_NOT_FOUND' })
  }
}

/** Suppression de l'organisation plateforme (`organizations.is_platform`) → 422. */
export class PlatformOrganizationLockedError extends DomainException {
  constructor(message: string = 'Vous ne pouvez pas supprimer l’organisation plateforme.') {
    super(message, { status: 422, code: 'E_PLATFORM_ORGANIZATION_LOCKED' })
  }
}

/** Suppression d'une organisation qui a encore des comptes ou des candidats → 409. */
export class OrganizationNotEmptyError extends DomainException {
  constructor(
    message: string = 'Impossible de supprimer une organisation qui compte encore des utilisateurs ou des talents.'
  ) {
    super(message, { status: 409, code: 'E_ORGANIZATION_NOT_EMPTY' })
  }
}
