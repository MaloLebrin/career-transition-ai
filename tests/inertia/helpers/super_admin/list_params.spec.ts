import {
  isCalendarDate,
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

  test('« super_admin » est ignoré : la liste exclut l’organisation plateforme (#229)', () => {
    expect(parseUserListParams({ role: 'super_admin' }).role).toBeNull()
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

describe('parseExerciseUsageParams — dates hors format (#181)', () => {
  const defaults = { from: '2026-10-31', to: '2026-11-30' }

  test('une date illisible, inexistante ou piégée prend la valeur par défaut', () => {
    for (const value of [
      'abc',
      'a"b',
      '2026-02-30',
      '2026-1-05',
      '2026-01-05T10:00',
      ' 2026-01-05',
    ]) {
      expect(parseExerciseUsageParams({ from: value, to: value }, defaults)).toEqual({
        ...defaults,
        organizationId: null,
      })
    }
  })

  test('un identifiant d’organisation partiellement numérique est ignoré', () => {
    expect(parseExerciseUsageParams({ organizationId: '7abc' }, defaults).organizationId).toBeNull()
  })
})

describe('isCalendarDate', () => {
  test('accepte une date existante, y compris un 29 février bissextile', () => {
    expect(isCalendarDate('2026-11-30')).toBe(true)
    expect(isCalendarDate('2028-02-29')).toBe(true)
  })

  test('refuse le reste', () => {
    expect(isCalendarDate('2027-02-29')).toBe(false)
    expect(isCalendarDate('2026-13-01')).toBe(false)
    expect(isCalendarDate(20261130)).toBe(false)
    expect(isCalendarDate(undefined)).toBe(false)
  })
})
