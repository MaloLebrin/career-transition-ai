import DomainException from '#exceptions/domain_exception'

/**
 * Erreurs métier des organisations (`#services/super_admin_organizations_service`,
 * `#services/organization_identity_service`).
 * Nom déjà pris : `organization_name_already_used_exception.ts`.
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

/** Slug choisi à la main et déjà porté par une autre organisation → 409, sous le champ `slug`. */
export class OrganizationSlugAlreadyUsedError extends DomainException {
  constructor(message: string = 'Ce slug est déjà utilisé par une autre organisation.') {
    super(message, { status: 409, code: 'E_ORGANIZATION_SLUG_ALREADY_USED', field: 'slug' })
  }
}

/** Slug saisi hors format (`ORGANIZATION_SLUG_PATTERN`) → 422, sous le champ `slug`. */
export class OrganizationSlugInvalidError extends DomainException {
  constructor(
    message: string = 'Le slug n’accepte que des minuscules sans accent, des chiffres et des tirets (ex. : cabinet-horizon).'
  ) {
    super(message, { status: 422, code: 'E_ORGANIZATION_SLUG_INVALID', field: 'slug' })
  }
}
