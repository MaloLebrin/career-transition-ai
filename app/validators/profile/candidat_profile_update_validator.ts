import { educationIssues, experienceIssues } from '#shared/helpers/employee/career_items'
import { careerItemsRule } from '#validators/profile/career_items_rule'
import vine, { SimpleMessagesProvider } from '@vinejs/vine'

/**
 * Payload for PUT /dashboard/candidat/profile (user + linked employee fields).
 * Pas d'`email` : l'adresse se change par sa propre demande, confirmée par lien
 * (`candidatEmailChangeValidator`).
 *
 * Champ absent : conservé ; champ facultatif vidé (`null`, les chaînes vides le
 * deviennent dans `config/bodyparser.ts`) : effacé. Le nom, obligatoire, ne peut
 * pas être vidé (#226).
 */
export const candidatProfileUpdateValidator = vine.create({
  name: vine
    .string()
    .parse((value) => (value === null ? '' : value))
    .trim()
    .minLength(1)
    .maxLength(255)
    .optional(),
  currentRole: vine.string().trim().maxLength(255).nullable().optional(),
  targetRole: vine.string().trim().maxLength(255).nullable().optional(),
  summary: vine.string().trim().maxLength(5000).nullable().optional(),
  onboarded: vine.boolean().optional(),

  /**
   * Optional onboarding arrays.
   * Une ligne commencée mais incomplète, ou sans date lisible, est refusée champ par
   * champ (`careerItemsRule`) ; une ligne entièrement vide est ignorée par le service.
   */
  experiences: vine
    .array(
      vine.object({
        title: vine.string().trim().maxLength(255).optional(),
        company: vine.string().trim().maxLength(255).optional(),
        type: vine.string().trim().maxLength(30).optional(),
        startDate: vine.string().trim().maxLength(255).optional(),
        endDate: vine.string().trim().maxLength(255).nullable().optional(),
        isCurrent: vine.boolean().optional(),
        description: vine.string().trim().maxLength(5000).optional(),
      })
    )
    .use(careerItemsRule(experienceIssues))
    .optional(),

  educations: vine
    .array(
      vine.object({
        degree: vine.string().trim().maxLength(255).optional(),
        school: vine.string().trim().maxLength(255).optional(),
        startDate: vine.string().trim().maxLength(255).optional(),
        endDate: vine.string().trim().maxLength(255).nullable().optional(),
        isCurrent: vine.boolean().optional(),
        description: vine.string().trim().maxLength(5000).optional(),
      })
    )
    .use(careerItemsRule(educationIssues))
    .optional(),

  skills: vine
    .array(
      vine.object({
        name: vine.string().trim().maxLength(255).optional(),
        level: vine.number().optional(),
      })
    )
    .optional(),
})

/** Messages affichés sous les champs du profil et de l'onboarding (#226). */
candidatProfileUpdateValidator.messagesProvider = new SimpleMessagesProvider({
  'name.minLength': 'Indiquez votre nom complet.',
  'maxLength': 'Ce champ est limité à {{ max }} caractères.',
  'string': 'Ce champ est invalide.',
  'boolean': 'Ce champ est invalide.',
  'number': 'Ce champ est invalide.',
  'array': 'Cette liste est invalide.',
  'object': 'Cette ligne est invalide.',
})
