import vine from '@vinejs/vine'

/** Retrait de l'expert d'un particulier (#236) : l'expert affiché à l'écran. */
export const removeExpertValidator = vine.create({
  currentExpertUserId: vine.number().positive(),
})

/** Remplacement de l'expert d'un particulier (#236). */
export const replaceExpertValidator = vine.create({
  currentExpertUserId: vine.number().positive(),
  expertUserId: vine.number().positive(),
})
