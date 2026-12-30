import { parseEmployeeListParams } from '#shared/helpers/employee/list_params'
import { describe, expect, test } from 'vitest'

describe('parseEmployeeListParams', () => {
  test('lit page, recherche et statut valide', () => {
    expect(parseEmployeeListParams({ page: '2', search: 'ma', status: 'completed' })).toEqual({
      page: 2,
      search: 'ma',
      status: 'completed',
      advisor: null,
    })
  })

  test('« hors archivés » est un filtre valide (#220)', () => {
    expect(parseEmployeeListParams({ status: 'unarchived' }).status).toBe('unarchived')
  })

  test('lit le filtre par conseiller, valeur inconnue ignorée (#230)', () => {
    expect(parseEmployeeListParams({ advisor: 'mine' }).advisor).toBe('mine')
    expect(parseEmployeeListParams({ advisor: 'unassigned' }).advisor).toBe('unassigned')
    expect(parseEmployeeListParams({ advisor: 'all' }).advisor).toBeNull()
    expect(parseEmployeeListParams({ advisor: '12' }).advisor).toBeNull()
  })

  test('un statut inconnu ou absent donne null', () => {
    expect(parseEmployeeListParams({ status: 'bogus' }).status).toBeNull()
    expect(parseEmployeeListParams({ status: 'all' }).status).toBeNull()
    expect(parseEmployeeListParams({}).status).toBeNull()
  })
})
