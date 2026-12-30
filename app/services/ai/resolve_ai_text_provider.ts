import type { AiTextCompletionProvider } from '#services/ai/ai_text_completion_provider'
import { MistralTextProvider } from '#services/ai/mistral_text_provider'
import { AI_PROVIDER_MODES, type AiProviderMode } from '#shared/constants/ai_provider'
import env from '#start/env'

/**
 * Fournisseur IA des jobs d'analyse, ou `null` si aucun n'est configuré
 * (`AI_PROVIDER=none` ou absent). Jamais de texte de remplacement (#225) : il
 * serait enregistré et affiché comme une analyse.
 */
export function resolveAiTextCompletionProvider(): AiTextCompletionProvider | null {
  const mode = (env.get('AI_PROVIDER') ?? AI_PROVIDER_MODES.NONE) as AiProviderMode
  return mode === AI_PROVIDER_MODES.MISTRAL ? new MistralTextProvider() : null
}

/**
 * Vrai si une analyse peut être lancée. Une clé manquante avec un fournisseur
 * choisi reste une erreur de configuration : l'analyse échoue et est signalée.
 */
export function isAiAnalysisConfigured(): boolean {
  return resolveAiTextCompletionProvider() !== null
}
