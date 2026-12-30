import { newPasswordRule } from '#validators/auth/password_rules'
import vine from '@vinejs/vine'

/**
 * Inscription d'un particulier (#93) : pas de rôle ni d'organisation dans le
 * payload — le service impose `employee` et l'organisation plateforme. La case
 * CGU est obligatoire (`accepted` : `on`, `1`, `true`, `yes`).
 */
export const registerCandidateValidator = vine.create({
  email: vine.string().trim().email().maxLength(255),
  password: newPasswordRule(),
  name: vine.string().trim().minLength(1).maxLength(255),
  acceptTerms: vine.accepted(),
})
