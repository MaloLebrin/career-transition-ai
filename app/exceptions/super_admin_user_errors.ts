import DomainException from '#exceptions/domain_exception'

/**
 * Erreurs métier de la gestion des utilisateurs par le super admin
 * (`#services/super_admin_users_service`).
 *
 * Elles étendent `DomainException` : `handler.ts` les traduit en flash +
 * redirect back sur une requête Inertia, en `{ message }` + statut sinon.
 */

/** Utilisateur absent, ou compte de l’organisation plateforme (hors périmètre) → 404. */
export class SuperAdminUserNotFoundError extends DomainException {
  constructor(message: string = 'Utilisateur introuvable.') {
    super(message, { status: 404, code: 'E_SUPER_ADMIN_USER_NOT_FOUND' })
  }
}

/** Son propre compte, celui d’un autre super admin ou d’un candidat : rôle non modifiable → 422. */
export class SuperAdminRoleLockedError extends DomainException {
  constructor(message: string = 'Le rôle d’un super administrateur ne peut pas être modifié ici.') {
    super(message, { status: 422, code: 'E_SUPER_ADMIN_ROLE_LOCKED' })
  }
}

/** Son propre compte ou celui d’un super admin : ni désactivation ni suppression → 422. */
export class SuperAdminUserLockedError extends DomainException {
  constructor(
    message: string = 'Ce compte ne peut être ni désactivé ni supprimé depuis cet écran.'
  ) {
    super(message, { status: 422, code: 'E_SUPER_ADMIN_USER_LOCKED' })
  }
}

/** Compte relié à des données (candidats, notes, synthèses…) : le désactiver plutôt → 422. */
export class SuperAdminUserHasDataError extends DomainException {
  constructor(
    message: string = 'Ce compte est relié à des données : désactivez-le plutôt que de le supprimer.'
  ) {
    super(message, { status: 422, code: 'E_SUPER_ADMIN_USER_HAS_DATA' })
  }
}
