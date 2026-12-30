import { describe, expect, test } from 'vitest'
import { DISC_BLOCKS } from '~/components/exercises/disc/disc_questionnaire'
import {
  DISC_BLOCK_COUNT,
  EXERCICE_RESULTS_TYPES,
  EXERCISE_LIST,
  isExerciceResultType,
  exerciceResultStatusValues,
  exerciceResultStatusValuesValues,
  exerciceResultTypesValues,
  QUALITATIVE_ANALYSIS_STATUSES,
  qualitativeAnalysisStatusValues,
} from '#shared/constants/exercises'
import { expectConsistentEnum } from './enum_contract.js'

describe('shared/constants/exercises', () => {
  test('types d’exercice : enum cohérent et figé (CHECK exercise_results.type)', () => {
    expectConsistentEnum(EXERCICE_RESULTS_TYPES, exerciceResultTypesValues, [
      'motivation',
      'values',
      'personality',
      'life_curve',
      'targeting',
      'disc',
      'circle_of_control',
      'skill_mapping',
    ])
  })

  test('isExerciceResultType : types actuels seulement, ni retirés ni en majuscules (#228)', () => {
    expect(exerciceResultTypesValues.every(isExerciceResultType)).toBe(true)
    expect(
      ['competencies', 'cv_analysis', 'DISC', '', null, undefined].some(isExerciceResultType)
    ).toBe(false)
  })

  test('statuts de résultat : enum cohérent et figé (CHECK exercise_results.status)', () => {
    expectConsistentEnum(exerciceResultStatusValues, exerciceResultStatusValuesValues, [
      'draft',
      'completed',
    ])
  })

  test('statuts d’analyse IA : enum cohérent et figé (CHECK exercise_results.qualitative_analysis_status, #171)', () => {
    expectConsistentEnum(QUALITATIVE_ANALYSIS_STATUSES, qualitativeAnalysisStatusValues, [
      'pending',
      'done',
      'failed',
      'unavailable',
    ])
  })

  describe('EXERCISE_LIST (page liste)', () => {
    test('chaque entrée pointe vers un type d’exercice existant, sans doublon', () => {
      const slugs = EXERCISE_LIST.map((entry) => entry.slug)
      expect(new Set(slugs).size).toBe(slugs.length)
      for (const slug of slugs) {
        expect(exerciceResultTypesValues).toContain(slug)
      }
    })

    test('chaque entrée a un titre et une description, titres distincts', () => {
      const titles = EXERCISE_LIST.map((entry) => entry.title)
      expect(new Set(titles).size).toBe(titles.length)
      for (const entry of EXERCISE_LIST) {
        expect(entry.title.trim(), entry.slug).not.toBe('')
        expect(entry.description.trim().length, entry.slug).toBeGreaterThan(10)
      }
    })

    test('ordre d’affichage : motivations et valeurs en premier', () => {
      expect(EXERCISE_LIST.slice(0, 2).map((entry) => entry.slug)).toEqual([
        EXERCICE_RESULTS_TYPES.MOTIVATION,
        EXERCICE_RESULTS_TYPES.VALUES,
      ])
    })

    test('chaque type a son entrée : aucun type sans écran (#228)', () => {
      expect(EXERCISE_LIST.map((entry) => entry.slug).toSorted()).toEqual(
        exerciceResultTypesValues.toSorted()
      )
    })
  })
})

describe('DISC_BLOCK_COUNT', () => {
  test('concorde avec le questionnaire affiché au candidat', () => {
    expect(DISC_BLOCK_COUNT).toBe(DISC_BLOCKS.length)
  })
})
