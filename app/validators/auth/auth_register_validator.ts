import { newPasswordRule } from '#validators/auth/password_rules'
import vine, { SimpleMessagesProvider } from '@vinejs/vine'

/** Inscription d'un cabinet : la case CGU est obligatoire, comme pour un particulier (#227). */
export const registerValidator = vine.create({
  email: vine.string().trim().email().maxLength(255),
  password: newPasswordRule(),
  name: vine.string().trim().minLength(1).maxLength(255),
  organizationName: vine.string().trim().minLength(1).maxLength(255),
  // Seuls les comptes conseillers peuvent être créés via ce formulaire public
  role: vine.enum(['advisor'] as const),
  acceptTerms: vine.accepted(),
})

/** Messages affichés sous les champs de l'inscription d'un cabinet (#226). */
registerValidator.messagesProvider = new SimpleMessagesProvider({
  'name.required': 'Indiquez votre nom complet.',
  'organizationName.required': 'Indiquez le nom de votre organisation.',
  'email.required': 'Indiquez votre adresse e-mail.',
  'password.required': 'Choisissez un mot de passe.',
  'acceptTerms.required': 'Acceptez les conditions d’utilisation pour créer votre compte.',
  'acceptTerms.accepted': 'Acceptez les conditions d’utilisation pour créer votre compte.',
  'email': 'Cette adresse e-mail n’est pas valide.',
  'password.minLength': 'Le mot de passe doit contenir au moins {{ min }} caractères.',
  'maxLength': 'Ce champ est limité à {{ max }} caractères.',
})
