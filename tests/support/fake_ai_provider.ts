import { MistralTextProvider } from '#services/ai/mistral_text_provider'
import { AI_PROVIDER_MODES } from '#shared/constants/ai_provider'
import { overrideEnv } from '#tests/utils/env'

/** Analyse rendue par défaut par le fournisseur IA simulé. */
export const FAKE_ANALYSIS = 'Analyse simulée : un profil curieux et persévérant.'

/** Fournisseur IA simulé : prompts reçus et réponse remplaçable. */
export interface FakeAiProvider {
  readonly prompts: string[]
  /** Réponse du fournisseur ; une erreur levée simule une panne. */
  respond: (prompt: string) => string | Promise<string>
}

const realCompleteText = MistralTextProvider.prototype.completeText
let restoreEnv: (() => void) | null = null

/**
 * Configure un fournisseur IA simulé pour le job d'analyse (`.env.test` fixe
 * `AI_PROVIDER=none` : sans ce fake, aucune analyse n'est lancée). Aucun appel
 * réseau ; sans clé, les écrans `/dashboard/ai/*` restent inertes.
 *
 * ```ts
 * let ai: FakeAiProvider
 * group.each.setup(() => {
 *   ai = swapFakeAiProvider()
 *   return () => restoreAiProvider()
 * })
 * ```
 */
export function swapFakeAiProvider(): FakeAiProvider {
  restoreAiProvider()
  const fake: FakeAiProvider = { prompts: [], respond: () => FAKE_ANALYSIS }
  restoreEnv = overrideEnv({ AI_PROVIDER: AI_PROVIDER_MODES.MISTRAL })
  MistralTextProvider.prototype.completeText = async (prompt) => {
    fake.prompts.push(prompt)
    return fake.respond(prompt)
  }
  return fake
}

/** Revient à l'état de `.env.test` : aucun fournisseur configuré. */
export function restoreAiProvider(): void {
  restoreEnv?.()
  restoreEnv = null
  MistralTextProvider.prototype.completeText = realCompleteText
}
