import vine from '@vinejs/vine'

/** Payload for POST /dashboard/candidat/profile/email-change. */
export const candidatEmailChangeValidator = vine.create({
  email: vine.string().trim().email().maxLength(255),
  current_password: vine.string().trim().minLength(1).maxLength(255),
})
