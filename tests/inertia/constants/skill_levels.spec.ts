import { describe, expect, test } from 'vitest'
import { SKILL_LEVEL_LABELS, SKILL_LEVELS, skillLevelLabel } from '#shared/constants/skill_levels'

describe('skill_levels', () => {
  test('échelle de 1 à 5, un libellé par niveau', () => {
    expect(SKILL_LEVELS).toEqual([1, 2, 3, 4, 5])
    expect(SKILL_LEVELS.map((level) => SKILL_LEVEL_LABELS[level])).toEqual([
      'Débutant',
      'Intermédiaire',
      'Confirmé',
      'Avancé',
      'Expert',
    ])
  })

  test('aucun libellé hors de l’échelle', () => {
    expect(skillLevelLabel(4)).toBe('Avancé')
    expect(skillLevelLabel(0)).toBeUndefined()
    expect(skillLevelLabel(6)).toBeUndefined()
  })
})
