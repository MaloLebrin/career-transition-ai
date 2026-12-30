import { MistralTextProvider } from '#services/ai/mistral_text_provider'
import {
  isAiAnalysisConfigured,
  resolveAiTextCompletionProvider,
} from '#services/ai/resolve_ai_text_provider'
import { withEnv } from '#tests/utils/env'
import { test } from '@japa/runner'

test.group('resolveAiTextCompletionProvider', () => {
  test('AI_PROVIDER=mistral : fournisseur Mistral, même sans clé (erreur signalée)', async ({
    assert,
  }) => {
    await withEnv({ AI_PROVIDER: 'mistral', MISTRAL_API_KEY: undefined }, () => {
      assert.instanceOf(resolveAiTextCompletionProvider(), MistralTextProvider)
      assert.isTrue(isAiAnalysisConfigured())
    })
  })

  test('AI_PROVIDER=none ou absent : aucun fournisseur, aucun texte de remplacement (#225)', async ({
    assert,
  }) => {
    for (const mode of ['none', undefined]) {
      await withEnv({ AI_PROVIDER: mode }, () => {
        assert.isNull(resolveAiTextCompletionProvider())
        assert.isFalse(isAiAnalysisConfigured())
      })
    }
  })
})
