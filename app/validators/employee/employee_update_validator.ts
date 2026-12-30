import vine from '@vinejs/vine'

/** Ni `status` ni `onboarded` : archiver, restaurer et terminer l'onboarding ont leur action (#214). */
export const updateEmployeeValidator = vine.create({
  advisorNotes: vine.string().trim().maxLength(5000).optional(),
  targetRole: vine.string().trim().maxLength(255).optional(),
  summary: vine.string().trim().maxLength(5000).optional(),
  name: vine.string().trim().maxLength(255).optional(),
  currentRole: vine.string().trim().maxLength(255).optional(),
})
