import { ClientErrorsService } from '#services/client_errors_service'
import {
  setErrorReporter,
  type ErrorContext,
  type ErrorReporter,
} from '#services/error_tracking_service'
import { SENTRY_TAG_MAX_LENGTH } from '#shared/constants/error_tracking'
import type { ClientErrorPayload } from '#shared/types/error_tracking/client_error'
import { test } from '@japa/runner'

const TOKEN = 'c0ffee'.repeat(11)

function fakeReporter() {
  const captured: { error: unknown; context: ErrorContext }[] = []
  const reporter: ErrorReporter = { capture: (error, context) => captured.push({ error, context }) }
  return { reporter, captured }
}

function payload(overrides: Partial<ClientErrorPayload> = {}): ClientErrorPayload {
  return {
    name: 'TypeError',
    message: `Cannot read properties of undefined (reading 'x') at /onboarding/${TOKEN}`,
    stack: `TypeError: boom\n    at render (https://app.example.com/onboarding/${TOKEN}?email=a@b.c:1:2)`,
    componentStack: '\n    at OnboardingFlow',
    url: `https://app.example.com/auth/verify-email/${TOKEN}?next=/dashboard`,
    ...overrides,
  }
}

/** Erreurs de rendu React remontées par le navigateur (#178). */
test.group('ClientErrorsService.report', (group) => {
  group.each.teardown(() => {
    setErrorReporter(null)
  })

  test("transmet l'erreur au suivi, nettoyée, avec l'id de session seulement", ({ assert }) => {
    const { reporter, captured } = fakeReporter()
    setErrorReporter(reporter)

    new ClientErrorsService().report(payload(), { userId: 12 })

    assert.lengthOf(captured, 1)
    const error = captured[0].error as Error
    assert.equal(error.name, 'TypeError')
    assert.include(error.message, '/onboarding/:token')
    // La query string (et ce qui la suit) disparaît avec le jeton.
    assert.include(error.stack ?? '', 'at render (https://app.example.com/onboarding/:token)')
    assert.deepEqual(captured[0].context, {
      userId: 12,
      tags: { source: 'browser', url: 'https://app.example.com/auth/verify-email/:token' },
      extra: {
        url: 'https://app.example.com/auth/verify-email/:token',
        componentStack: '\n    at OnboardingFlow',
      },
    })
    assert.notInclude(JSON.stringify([error.message, error.stack, captured[0].context]), TOKEN)
    assert.notInclude(error.stack ?? '', 'a@b.c')
  })

  test('invité : userId null, sans componentStack', ({ assert }) => {
    const { reporter, captured } = fakeReporter()
    setErrorReporter(reporter)

    new ClientErrorsService().report(payload({ componentStack: undefined }), { userId: null })

    assert.isNull(captured[0].context.userId)
    assert.notProperty(captured[0].context.extra, 'componentStack')
  })

  // Revue #199 : `new Error()` (message vide → null au bodyparser) n'était jamais remontée.
  test('sans message, le nom de l’erreur en tient lieu', ({ assert }) => {
    const { reporter, captured } = fakeReporter()
    setErrorReporter(reporter)

    new ClientErrorsService().report(payload({ message: undefined }), { userId: null })

    assert.equal((captured[0].error as Error).message, 'TypeError')
  })

  // 3ᵉ revue #199 : Sentry perd un tag de plus de 200 caractères.
  test("tronque le tag url à 200 caractères, l'URL complète va dans extra", ({ assert }) => {
    const { reporter, captured } = fakeReporter()
    setErrorReporter(reporter)
    const longUrl = `https://app.example.com/${'page/'.repeat(100)}fin`

    new ClientErrorsService().report(payload({ url: longUrl }), { userId: null })

    assert.lengthOf(captured[0].context.tags!.url, SENTRY_TAG_MAX_LENGTH)
    assert.equal(captured[0].context.extra!.url, longUrl)
  })
})
