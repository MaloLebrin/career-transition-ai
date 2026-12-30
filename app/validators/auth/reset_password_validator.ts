import { newPasswordRule } from '#validators/auth/password_rules'
import vine from '@vinejs/vine'

/** Nouveau mot de passe choisi depuis un lien « mot de passe oublié » (#68). */
export const resetPasswordValidator = vine.create({
  password: newPasswordRule(),
  password_confirmation: vine.string().trim().sameAs('password'),
})
