import { describe, expect, test } from 'vitest'
import { restoreEmptyTexts } from '../../../../shared/helpers/exercise/saved_texts'

describe('restoreEmptyTexts', () => {
  test('null redevient une chaîne vide, le reste est inchangé', () => {
    expect(restoreEmptyTexts({ mission: 'Paie', activity: null, order: 0 })).toEqual({
      mission: 'Paie',
      activity: '',
      order: 0,
    })
  })

  test('saisie absente : objet vide', () => {
    expect(restoreEmptyTexts(null)).toEqual({})
    expect(restoreEmptyTexts(undefined)).toEqual({})
  })
})
