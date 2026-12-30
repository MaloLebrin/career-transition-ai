import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '#shared/constants/password'
import vine from '@vinejs/vine'

/** Mot de passe que l'on crée ou change : seule règle de longueur de l'application. */
export const newPasswordRule = () =>
  vine.string().trim().minLength(PASSWORD_MIN_LENGTH).maxLength(PASSWORD_MAX_LENGTH)

/**
 * Mot de passe existant, saisi pour se connecter ou confirmer une action : requis, sans longueur
 * minimale. L'ancienne règle en acceptait 6, ces comptes doivent continuer à se connecter.
 */
export const existingPasswordRule = () =>
  vine.string().trim().minLength(1).maxLength(PASSWORD_MAX_LENGTH)
