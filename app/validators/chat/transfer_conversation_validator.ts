import vine from '@vinejs/vine'

/** Transfert d'une conversation à un autre expert de la plateforme (#216). */
export const transferChatConversationValidator = vine.create({
  expertUserId: vine.number().withoutDecimals().positive(),
})
