import { describe, expect, test } from 'vitest'
import {
  CLIENT_ERROR_LIMITS,
  CLIENT_ERRORS_PATH,
  SENTRY_TAG_MAX_LENGTH,
  TOKEN_LIKE_SEGMENT_MIN_LENGTH,
  TOKEN_PATH_PREFIXES,
  TOKEN_PLACEHOLDER,
} from '#shared/constants/error_tracking'

describe('shared/constants/error_tracking (#178)', () => {
  test('routes à jeton : les liens envoyés par e-mail', () => {
    expect(TOKEN_PATH_PREFIXES).toEqual([
      '/onboarding',
      '/auth/password-reset',
      '/auth/verify-email',
    ])
    expect(TOKEN_PLACEHOLDER).toBe(':token')
  })

  test('un jeton de 64 hex est plus long que le seuil générique', () => {
    expect(TOKEN_LIKE_SEGMENT_MIN_LENGTH).toBeLessThanOrEqual(64)
    expect(TOKEN_LIKE_SEGMENT_MIN_LENGTH).toBeGreaterThan(20)
  })

  test('endpoint et tailles maximales des rapports navigateur', () => {
    expect(CLIENT_ERRORS_PATH).toBe('/client-errors')
    expect(CLIENT_ERROR_LIMITS).toEqual({
      name: 100,
      message: 500,
      stack: 8000,
      componentStack: 4000,
      url: 2000,
    })
  })

  test('longueur maximale d’un tag Sentry', () => {
    expect(SENTRY_TAG_MAX_LENGTH).toBe(200)
  })
})
