import { describe, expect, test } from 'vitest'

import { flashedError } from '~/helpers/flash_outcome'

describe('flashedError', () => {
  test('renvoie le message de refus porté par la redirection', () => {
    expect(flashedError({ props: { flash: { error: 'Note introuvable.' } } })).toBe(
      'Note introuvable.'
    )
  })

  test('null sans flash, sans erreur ou avec une erreur vide', () => {
    expect(flashedError({})).toBeNull()
    expect(flashedError({ props: {} })).toBeNull()
    expect(flashedError({ props: { flash: { success: 'Enregistré.' } } })).toBeNull()
    expect(flashedError({ props: { flash: { error: '' } } })).toBeNull()
  })
})
