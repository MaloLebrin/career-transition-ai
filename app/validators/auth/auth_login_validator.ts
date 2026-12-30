import { existingPasswordRule } from '#validators/auth/password_rules'
import vine from '@vinejs/vine'

export const loginValidator = vine.create({
  email: vine.string().trim().email().maxLength(255),
  password: existingPasswordRule(),
})
