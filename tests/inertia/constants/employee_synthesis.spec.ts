import {
  SYNTHESIS_TEXT_FIELDS,
  SYNTHESIS_TEXT_MAX_LENGTH,
} from '#shared/constants/employee_synthesis'
import { describe, expect, test } from 'vitest'

describe('constantes de la synthèse (#181)', () => {
  test('borne de saisie des textes', () => {
    expect(SYNTHESIS_TEXT_MAX_LENGTH).toBe(20_000)
  })

  test('les trois textes modifiables par le conseiller', () => {
    expect([...SYNTHESIS_TEXT_FIELDS].sort()).toEqual([
      'executiveSummaryOverride',
      'expertCommentsShared',
      'expertNotesInternal',
    ])
  })
})
