import DomainException from '#exceptions/domain_exception'

/**
 * Erreurs métier de la vérification d'e-mail (`#services/email_verification_service`, #98).
 *
 * Elles étendent `DomainException` : `handler.ts` les traduit en flash +
 * redirect back sur une requête Inertia, en `{ message }` + statut sinon.
 */

/** Renvoi du lien demandé pour une adresse déjà vérifiée → 409. */
export class EmailAlreadyVerifiedError extends DomainException {
  constructor(message: string = 'Votre adresse e-mail est déjà vérifiée.') {
    super(message, { status: 409, code: 'E_EMAIL_ALREADY_VERIFIED' })
  }
}

/**
 * Changement d'e-mail (#143) : la nouvelle adresse appartient déjà à un autre
 * compte (à la demande, ou prise entre l'envoi du lien et le clic) → 409, erreur
 * affichée sous le champ `email`.
 */
export class EmailChangeConflictError extends DomainException {
  constructor(message: string = 'Cette adresse e-mail est déjà utilisée par un autre compte.') {
    super(message, { status: 409, code: 'E_EMAIL_CHANGE_CONFLICT', field: 'email' })
  }
}

/**
 * Changement d'e-mail (#143) : le lien n'a pas pu partir vers la nouvelle
 * adresse. La demande est annulée (jeton invalidé) et rien n'est enregistré → 503,
 * erreur affichée sous le champ `email`.
 */
export class EmailChangeLinkNotSentError extends DomainException {
  constructor(
    message: string = 'Le lien de confirmation n’a pas pu être envoyé : vos modifications ne sont pas enregistrées. Réessayez dans quelques minutes.'
  ) {
    super(message, { status: 503, code: 'E_EMAIL_CHANGE_LINK_NOT_SENT', field: 'email' })
  }
}
