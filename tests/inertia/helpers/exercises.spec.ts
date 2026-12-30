import { describe, test, expect } from 'vitest'
import { getExerciseTitle, latestExerciseAnalysis } from '../../../shared/helpers/exercises'

describe('shared/helpers/exercises', () => {
  test('getExerciseTitle returns mapped title for known slug', () => {
    expect(getExerciseTitle('motivation')).toBe('Analyse Motivations')
    expect(getExerciseTitle('MOTIVATION')).toBe('Analyse Motivations')
  })

  test('getExerciseTitle falls back for unknown type', () => {
    expect(getExerciseTitle('unknown_type')).toBe('unknown_type')
  })
})

describe('latestExerciseAnalysis', () => {
  const analyzed = (type: string, date: string, qualitativeAnalysis: string | null) => ({
    type,
    date,
    qualitativeAnalysis,
  })

  test('renvoie l’analyse la plus récente du type demandé', () => {
    const results = [
      analyzed('values', '2026-01-01', 'ancienne'),
      analyzed('values', '2026-02-01', 'récente'),
      analyzed('disc', '2026-03-01', 'autre exercice'),
      analyzed('values', '2026-04-01', null),
    ]
    expect(latestExerciseAnalysis(results, 'VALUES')).toBe('récente')
  })

  test('null sans analyse', () => {
    expect(latestExerciseAnalysis([], 'values')).toBeNull()
    expect(latestExerciseAnalysis([analyzed('values', '2026-01-01', null)], 'values')).toBeNull()
  })
})
