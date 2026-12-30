import { describe, expect, test } from 'vitest'
import { NOTE_READERS_NOTICES, NOTE_VISIBILITY, noteVisibilityValues } from '#shared/constants/note'
import { expectConsistentEnum } from './enum_contract.js'

describe('shared/constants/note', () => {
  test('enum cohérent et figé (CHECK notes.visibility)', () => {
    expectConsistentEnum(NOTE_VISIBILITY, noteVisibilityValues, ['private', 'shared'])
  })

  test('« private » (note réservée au conseiller) est distincte de « shared »', () => {
    expect(NOTE_VISIBILITY.PRIVATE).not.toBe(NOTE_VISIBILITY.SHARED)
  })

  test('chaque visibilité dit qui lira la note, export des données compris (#230)', () => {
    expect(Object.keys(NOTE_READERS_NOTICES).sort()).toEqual([...noteVisibilityValues].sort())
    expect(NOTE_READERS_NOTICES.private).toMatch(/Vous seul.*l'administrateur.*export/)
    expect(NOTE_READERS_NOTICES.shared).toContain("l'accompagné")
  })
})
