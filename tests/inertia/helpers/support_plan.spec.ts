import { describe, expect, test } from 'vitest'
import {
  latestResultPerType,
  nextStepNumber,
  normalizeExerciseType,
  resultsForStep,
} from '#shared/helpers/support_plan'

describe('normalizeExerciseType', () => {
  test('met en majuscules et remplace les tirets', () => {
    expect(normalizeExerciseType('life-curve')).toBe('LIFE_CURVE')
    expect(normalizeExerciseType('life_curve')).toBe('LIFE_CURVE')
    expect(normalizeExerciseType('DISC')).toBe('DISC')
  })

  test('type absent : chaîne vide', () => {
    expect(normalizeExerciseType(undefined)).toBe('')
    expect(normalizeExerciseType(null)).toBe('')
  })
})

describe('nextStepNumber (#219)', () => {
  test('suit le plus grand numéro, pas le nombre d’étapes', () => {
    expect(nextStepNumber([])).toBe(1)
    expect(nextStepNumber([{ sortOrder: 0 }, { sortOrder: 1 }])).toBe(3)
    expect(nextStepNumber([{ sortOrder: 0 }, { sortOrder: 4 }])).toBe(6)
    expect(nextStepNumber([{ sortOrder: null }])).toBe(2)
  })
})

describe('resultsForStep', () => {
  const results = [
    { id: 1, type: 'VALUES' },
    { id: 2, type: 'life_curve' },
    { id: 3, type: 'disc' },
  ]

  test('garde les résultats des exercices associés, quelle que soit la forme du type', () => {
    expect(resultsForStep({ associatedExercises: ['values', 'life-curve'] }, results)).toEqual([
      results[0],
      results[1],
    ])
  })

  test('étape sans exercice associé : aucun résultat', () => {
    expect(resultsForStep({ associatedExercises: [] }, results)).toEqual([])
    expect(resultsForStep({}, results)).toEqual([])
    expect(resultsForStep({ associatedExercises: null }, results)).toEqual([])
  })
})

describe('latestResultPerType', () => {
  test('un résultat par type (casse ignorée), le plus récent', () => {
    const latest = latestResultPerType([
      { id: 1, type: 'VALUES', date: '2024-02-01' },
      { id: 2, type: 'disc', date: null },
      { id: 3, type: 'values', date: '2024-03-15' },
      { id: 4, type: 'values', date: '2024-01-01' },
    ])
    expect(latest.map((r) => r.id)).toEqual([3, 2])
  })

  test('un résultat daté remplace un non daté, jamais l’inverse', () => {
    expect(
      latestResultPerType([
        { id: 1, type: 'disc', date: null },
        { id: 2, type: 'disc', date: '2024-01-01' },
        { id: 3, type: 'disc' },
      ]).map((r) => r.id)
    ).toEqual([2])
  })

  test('à date égale, le premier rencontré reste', () => {
    expect(
      latestResultPerType([
        { id: 1, type: 'disc', date: '2024-01-01' },
        { id: 2, type: 'disc', date: '2024-01-01' },
      ]).map((r) => r.id)
    ).toEqual([1])
  })

  test('liste vide', () => {
    expect(latestResultPerType([])).toEqual([])
  })
})
