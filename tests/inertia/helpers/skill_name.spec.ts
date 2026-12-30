import { normalizeSkillName, skillNameKey } from '#shared/helpers/skill_name'
import { describe, expect, test } from 'vitest'

describe('skill_name', () => {
  test('normalizeSkillName rogne et réduit les espaces, casse conservée', () => {
    expect(normalizeSkillName('  Gestion \t de  Projet ')).toBe('Gestion de Projet')
  })

  test('skillNameKey ignore aussi la casse', () => {
    expect(skillNameKey(' GESTION  de projet')).toBe(skillNameKey('Gestion de Projet'))
    expect(skillNameKey('C++')).not.toBe(skillNameKey('C'))
    expect(skillNameKey('   ')).toBe('')
  })
})
