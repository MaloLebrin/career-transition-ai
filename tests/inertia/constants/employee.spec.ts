import { describe, expect, test } from 'vitest'
import {
  EMPLOYEE_STATUS_TRANSLATIONS,
  EMPLOYEE_TRACKING_STATUSES,
  EMPLOYEES_STATUS,
  employeeAdvisorFilterValues,
  employeeAdvisorPath,
  employeeStatusFilterValues,
  employeeStatusPath,
  employeeStatusValues,
} from '#shared/constants/employee'
import { expectConsistentEnum } from './enum_contract.js'

describe('shared/constants/employee', () => {
  test('enum cohérent et figé (CHECK employees.status)', () => {
    expectConsistentEnum(EMPLOYEES_STATUS, employeeStatusValues, [
      'active',
      'completed',
      'on-hold',
      'archived',
      'onboarding',
    ])
  })

  test('filtres de la liste : les statuts, plus « hors archivés » (#220)', () => {
    expect(employeeStatusFilterValues).toEqual([...employeeStatusValues, 'unarchived'])
  })

  test('chaque statut a exactement une traduction, non vide', () => {
    expect(Object.keys(EMPLOYEE_STATUS_TRANSLATIONS).sort()).toEqual(
      [...employeeStatusValues].sort()
    )
    for (const label of Object.values(EMPLOYEE_STATUS_TRANSLATIONS)) {
      expect(label.trim()).not.toBe('')
    }
  })

  test('les libellés sont distincts et en français', () => {
    const labels = Object.values(EMPLOYEE_STATUS_TRANSLATIONS)
    expect(new Set(labels).size).toBe(labels.length)
    expect(EMPLOYEE_STATUS_TRANSLATIONS[EMPLOYEES_STATUS.ON_HOLD]).toBe('En pause')
    expect(EMPLOYEE_STATUS_TRANSLATIONS[EMPLOYEES_STATUS.ARCHIVED]).toBe('Archivé')
  })

  test('statuts de suivi : ni archivé ni onboarding (#228)', () => {
    expect(EMPLOYEE_TRACKING_STATUSES).toEqual(['active', 'on-hold', 'completed'])
    expect(employeeStatusPath(5)).toBe('/dashboard/conseiller/employees/5/status')
  })

  test('filtre par conseiller et chemin d’assignation (#230)', () => {
    expect(employeeAdvisorFilterValues).toEqual(['mine', 'unassigned'])
    expect(employeeAdvisorPath(5)).toBe('/dashboard/conseiller/employees/5/advisor')
  })
})
