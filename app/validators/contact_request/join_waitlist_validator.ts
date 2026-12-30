import vine, { SimpleMessagesProvider } from '@vinejs/vine'

/** Liste d'attente des particuliers (#227) : l'adresse seule. */
export const joinWaitlistValidator = vine.create({
  email: vine.string().trim().email().maxLength(255),
})

joinWaitlistValidator.messagesProvider = new SimpleMessagesProvider({
  'email.required': 'Indiquez votre adresse e-mail.',
  'email': 'Cette adresse e-mail n’est pas valide.',
  'maxLength': 'Ce champ est limité à {{ max }} caractères.',
})
