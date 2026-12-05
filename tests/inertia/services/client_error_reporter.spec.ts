import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { CLIENT_ERROR_LIMITS, CLIENT_ERRORS_PATH } from '#shared/constants/error_tracking'
import {
  CLIENT_ERROR_DEDUPE_MAX_KEYS,
  CLIENT_ERROR_DEDUPE_MS,
  buildClientErrorPayload,
  clientErrorDedupeSize,
  reportClientError,
  resetClientErrorReporter,
} from '../../../inertia/services/client_error_reporter'

const TOKEN = '7e'.repeat(32)

async function sentPayload(sendBeacon: ReturnType<typeof vi.fn>, call = 0) {
  const [path, blob] = sendBeacon.mock.calls[call] as [string, Blob]
  expect(path).toBe(CLIENT_ERRORS_PATH)
  expect(blob.type).toBe('application/json')
  // Le Blob de jsdom n'a pas `.text()`.
  const text = await new Promise<string>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.readAsText(blob)
  })
  return JSON.parse(text)
}

describe('client_error_reporter (#178)', () => {
  let sendBeacon: ReturnType<typeof vi.fn>

  beforeEach(() => {
    resetClientErrorReporter()
    sendBeacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })
    window.history.replaceState({}, '', `/auth/verify-email/${TOKEN}?email=jeanne@example.com`)
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
    vi.restoreAllMocks()
  })

  test('envoie un rapport nettoyé par sendBeacon, sans données de la page', async () => {
    const error = new TypeError(`échec sur /onboarding/${TOKEN}`)

    reportClientError(error, '\n    at OnboardingFlow')

    expect(sendBeacon).toHaveBeenCalledOnce()
    const payload = await sentPayload(sendBeacon)
    expect(Object.keys(payload).sort()).toEqual([
      'componentStack',
      'message',
      'name',
      'stack',
      'url',
    ])
    expect(payload.name).toBe('TypeError')
    expect(payload.message).toBe('échec sur /onboarding/:token')
    expect(payload.url).toBe(`${window.location.origin}/auth/verify-email/:token`)
    expect(payload.componentStack).toBe('\n    at OnboardingFlow')
    expect(JSON.stringify(payload)).not.toContain(TOKEN)
    expect(JSON.stringify(payload)).not.toContain('jeanne@example.com')
  })

  test('tronque les champs aux tailles acceptées par le serveur', () => {
    const error = new Error('x'.repeat(CLIENT_ERROR_LIMITS.message + 50))
    error.stack = 'y'.repeat(CLIENT_ERROR_LIMITS.stack + 50)

    const payload = buildClientErrorPayload(error, 'z'.repeat(5000), '/dashboard')

    expect(payload.message).toHaveLength(CLIENT_ERROR_LIMITS.message)
    expect(payload.stack).toHaveLength(CLIENT_ERROR_LIMITS.stack)
    expect(payload.componentStack).toHaveLength(CLIENT_ERROR_LIMITS.componentStack)
  })

  test("accepte une valeur levée qui n'est pas une Error", () => {
    const payload = buildClientErrorPayload('chaîne levée', null, '/x')
    expect(payload).toMatchObject({ name: 'Error', message: 'chaîne levée', url: '/x' })
    expect(payload.componentStack).toBeUndefined()
  })

  // Revue #199 : le serveur refusait le message vide, l'erreur était perdue.
  test('une erreur sans message envoie son nom à la place', () => {
    expect(buildClientErrorPayload(new Error(), null, '/x').message).toBe('Error')
    expect(buildClientErrorPayload(new TypeError(), null, '/x').message).toBe('TypeError')
  })

  // 3ᵉ revue #199 : un nom fait de blancs était refusé par le validator, le rapport perdu.
  test('normalise le nom et l’URL comme le validator du serveur', () => {
    const error = new Error('x')
    error.name = '  '

    const payload = buildClientErrorPayload(error, null, '   ')

    expect(payload.name).toBe('Error')
    expect(payload.url).toBe('/')
  })

  test('la même erreur sur la même page ne part qu’une fois', () => {
    reportClientError(new Error('boom'))
    reportClientError(new Error('boom'))
    reportClientError(new Error('autre'))

    expect(sendBeacon).toHaveBeenCalledTimes(2)
  })

  // Revue #199 : la carte grossissait sans fin dans un onglet ouvert longtemps.
  test('la carte de dédoublonnage oublie les envois sortis de la fenêtre', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    reportClientError(new Error('boom'))
    expect(clientErrorDedupeSize()).toBe(1)

    now.mockReturnValue(1_000_000 + CLIENT_ERROR_DEDUPE_MS)
    reportClientError(new Error('autre'))

    expect(clientErrorDedupeSize()).toBe(1)
    reportClientError(new Error('boom'))
    expect(sendBeacon).toHaveBeenCalledTimes(3)
  })

  test('la carte de dédoublonnage reste plafonnée', () => {
    vi.spyOn(Date, 'now').mockReturnValue(2_000_000)

    Array.from({ length: CLIENT_ERROR_DEDUPE_MAX_KEYS + 10 }, (_, index) =>
      reportClientError(new Error(`erreur ${index}`))
    )

    expect(clientErrorDedupeSize()).toBe(CLIENT_ERROR_DEDUPE_MAX_KEYS)
    expect(sendBeacon).toHaveBeenCalledTimes(CLIENT_ERROR_DEDUPE_MAX_KEYS + 10)
  })

  test('ne lève jamais, même sans sendBeacon ou si l’envoi échoue', () => {
    sendBeacon.mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => reportClientError(new Error('boom'))).not.toThrow()

    Object.defineProperty(navigator, 'sendBeacon', { value: undefined, configurable: true })
    expect(() => reportClientError(new Error('boom 2'))).not.toThrow()
  })
})
