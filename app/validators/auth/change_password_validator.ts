import { existingPasswordRule, newPasswordRule } from '#validators/auth/password_rules'
import vine from '@vinejs/vine'

/** Changement de mot de passe d'un utilisateur connecté (#68). */
export const changePasswordValidator = vine.create({
  current_password: existingPasswordRule(),
  password: newPasswordRule().notSameAs('current_password'),
  password_confirmation: vine.string().trim().sameAs('password'),
})
