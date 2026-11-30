import { SYNTHESIS_TEXT_MAX_LENGTH } from '#shared/constants/employee_synthesis'
import vine, { SimpleMessagesProvider } from '@vinejs/vine'

export { SYNTHESIS_TEXT_MAX_LENGTH }

const synthesisText = () => vine.string().trim().maxLength(SYNTHESIS_TEXT_MAX_LENGTH).nullable()

/**
 * Enregistrement de la synthèse par le conseiller
 * (`PUT /dashboard/conseiller/employees/:id/synthesis`, #181). Textes rognés ;
 * un champ absent, vide ou fait d'espaces est enregistré à `null` par
 * `EmployeeSynthesisService.updateAdvisorContent`.
 */
export const updateSynthesisValidator = vine.create(
  vine.object({
    expertNotesInternal: synthesisText().optional(),
    expertCommentsShared: synthesisText().optional(),
    executiveSummaryOverride: synthesisText().optional(),
  })
)

/** Messages affichés sous les champs de la page Synthèse (#181). */
updateSynthesisValidator.messagesProvider = new SimpleMessagesProvider({
  string: 'Ce texte est invalide.',
  maxLength: `Ce texte dépasse ${SYNTHESIS_TEXT_MAX_LENGTH.toLocaleString('fr-FR')} caractères.`,
})
