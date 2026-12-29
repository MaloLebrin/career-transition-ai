import { Exception } from '@adonisjs/core/exceptions'

/**
 * Base exception for domain/business errors.
 * Use subclasses or this with status + code for consistent API and Inertia handling.
 * `field` : champ de formulaire fautif, pour afficher aussi l'erreur sous ce champ.
 */
export default class DomainException extends Exception {
  declare field?: string

  constructor(message: string, options: { status?: number; code?: string; field?: string } = {}) {
    super(message, {
      status: options.status ?? 400,
      code: options.code ?? 'E_DOMAIN_ERROR',
    })
    this.field = options.field
  }
}
