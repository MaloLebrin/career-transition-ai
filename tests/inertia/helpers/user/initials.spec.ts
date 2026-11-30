import { describe, expect, test } from 'vitest'
import { initialsOf } from '#shared/helpers/user/initials'

describe('initialsOf', () => {
  test('première lettre du premier et du dernier mot', () => {
    expect(initialsOf('Claire Moreau')).toBe('CM')
    expect(initialsOf('Marie-Claire de la Fontaine')).toBe('MF')
  })

  test('un seul mot : une seule initiale', () => {
    expect(initialsOf('Éloïse')).toBe('É')
  })

  test('majuscules, accents conservés, espaces ignorés', () => {
    expect(initialsOf('  élodie   ğül ')).toBe('ÉĞ')
  })

  test('nom vide ou absent : « ? »', () => {
    expect(initialsOf('')).toBe('?')
    expect(initialsOf('   ')).toBe('?')
    expect(initialsOf(null)).toBe('?')
    expect(initialsOf(undefined)).toBe('?')
  })
})
