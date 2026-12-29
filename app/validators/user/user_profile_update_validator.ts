import vine from '@vinejs/vine'

/**
 * Profil conseiller / admin. Le mot de passe actuel n'est exigé que si
 * l'adresse change : `EmailVerificationService.requestEmailChange` le contrôle.
 */
export const userProfileUpdateValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(255),
  email: vine.string().trim().email().maxLength(255),
  current_password: vine.string().trim().maxLength(255).optional(),
})
