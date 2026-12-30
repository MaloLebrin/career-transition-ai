import {
  ADVISOR_EMPLOYEES_PATH,
  ADVISOR_HOME_LIMITS,
  ADVISOR_UNARCHIVED_EMPLOYEES_PATH,
} from '#shared/constants/advisor_home'
import { describe, expect, test } from 'vitest'

describe('constantes de l’espace conseiller (#176)', () => {
  test('les bornes sont des entiers positifs', () => {
    for (const limit of Object.values(ADVISOR_HOME_LIMITS)) {
      expect(Number.isInteger(limit)).toBe(true)
      expect(limit).toBeGreaterThan(0)
    }
  })

  test('les liens « Voir tous » mènent à la liste paginée des candidats', () => {
    expect(ADVISOR_EMPLOYEES_PATH).toBe('/dashboard/conseiller/employees')
    expect(ADVISOR_UNARCHIVED_EMPLOYEES_PATH).toBe(
      '/dashboard/conseiller/employees?status=unarchived'
    )
  })
})
