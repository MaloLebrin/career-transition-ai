import { newPasswordRule } from '#validators/auth/password_rules'
import vine from '@vinejs/vine'

export const onboardingSetPasswordValidator = vine.create(
  vine.object({
    password: newPasswordRule(),
    password_confirmation: vine.string().trim().sameAs('password'),
  })
)
