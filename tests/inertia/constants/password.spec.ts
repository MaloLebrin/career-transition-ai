import {
  PASSWORD_HINT,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_PLACEHOLDER,
} from '#shared/constants/password'
import { describe, expect, test } from 'vitest'

describe('règle du mot de passe', () => {
  test('8 caractères au minimum, borne haute cohérente', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8)
    expect(PASSWORD_MAX_LENGTH).toBeGreaterThan(PASSWORD_MIN_LENGTH)
  })

  test('les textes affichés suivent la règle', () => {
    expect(PASSWORD_HINT).toBe('Au moins 8 caractères.')
    expect(PASSWORD_PLACEHOLDER).toBe('Minimum 8 caractères')
  })
})
