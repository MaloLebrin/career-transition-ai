import vine from '@vinejs/vine'

/** Longueur maximale d'un texte de la synthèse (colonnes `text`, borne de saisie). */
export const SYNTHESIS_TEXT_MAX_LENGTH = 20_000

const synthesisText = () => vine.string().trim().maxLength(SYNTHESIS_TEXT_MAX_LENGTH).nullable()

/**
 * Enregistrement de la synthèse par le conseiller
 * (`PUT /dashboard/conseiller/employees/:id/synthesis`, #181). Un champ absent
 * ou vide est enregistré à `null`, comme avant le validateur.
 */
export const updateSynthesisValidator = vine.create(
  vine.object({
    expertNotesInternal: synthesisText().optional(),
    expertCommentsShared: synthesisText().optional(),
    executiveSummaryOverride: synthesisText().optional(),
  })
)
