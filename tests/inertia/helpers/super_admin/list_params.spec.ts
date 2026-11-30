import {
  parseExerciseUsageParams,
  parseOrganizationListParams,
  parseUserListParams,
} from '#shared/helpers/super_admin/list_params'
import { describe, expect, test } from 'vitest'

describe('parseOrganizationListParams', () => {
  test('lit page, recherche et seuil de candidats', () => {
    expect(parseOrganizationListParams({ page: '2', search: 'a', minEmployees: '5' })).toEqual({
      page: 2,
      search: 'a',
      minEmployees: 5,
    })
  })

  test('un seuil absent, nul, négatif ou non numérique est ignoré', () => {
    for (const minEmployees of [undefined, '', '0', '-3', 'abc']) {
      expect(parseOrganizationListParams({ minEmployees }).minEmployees).toBeNull()
    }
  })
})

describe('parseUserListParams', () => {
  test('lit un rôle valide', () => {
    expect(parseUserListParams({ role: 'admin', search: 'x' })).toEqual({
      page: 1,
      search: 'x',
      role: 'admin',
    })
  })

  test('un rôle inconnu ou « all » est ignoré', () => {
    expect(parseUserListParams({ role: 'root' }).role).toBeNull()
    expect(parseUserListParams({ role: 'all' }).role).toBeNull()
  })
})

describe('parseExerciseUsageParams', () => {
  const defaults = { from: '2026-10-31', to: '2026-11-30' }

  test('lit la période et l’organisation', () => {
    expect(
      parseExerciseUsageParams(
        { from: '2026-01-01', to: '2026-02-01', organizationId: '7' },
        defaults
      )
    ).toEqual({ from: '2026-01-01', to: '2026-02-01', organizationId: 7 })
  })

  test('dates absentes ou vides : valeurs par défaut ; organisation invalide ignorée', () => {
    expect(parseExerciseUsageParams({ from: '', organizationId: 'abc' }, defaults)).toEqual({
      ...defaults,
      organizationId: null,
    })
    expect(parseExerciseUsageParams({ organizationId: '0' }, defaults).organizationId).toBeNull()
    expect(parseExerciseUsageParams({ organizationId: ['3'] }, defaults).organizationId).toBeNull()
  })
})
