import {
  educationIssues,
  experienceIssues,
  parseCareerDate,
} from '#shared/helpers/employee/career_items'
import { describe, expect, test } from 'vitest'

describe('parseCareerDate', () => {
  test.each([
    ['2019-03', '2019-03-01'],
    [' 2019-03-15 ', '2019-03-15'],
  ])('%s est lisible', (raw, expected) => {
    expect(parseCareerDate(raw)?.toISODate()).toBe(expected)
  })

  test.each(['', 'mars 2019', '2019-13', null, undefined, 2019])('%s ne l’est pas', (raw) => {
    expect(parseCareerDate(raw)).toBeNull()
  })
})

describe('lignes à corriger (#226)', () => {
  const complete = { title: 'Comptable', company: 'Fiducial', startDate: '2018-01' }

  test('ligne complète, ou entièrement vide : rien', () => {
    expect(experienceIssues(complete)).toEqual([])
    expect(experienceIssues({ title: ' ', company: '', startDate: null })).toEqual([])
    expect(educationIssues({ isCurrent: true })).toEqual([])
  })

  test('chaque champ obligatoire manquant est nommé', () => {
    expect(experienceIssues({ description: 'Missions' }).map(({ field }) => field)).toEqual([
      'title',
      'company',
      'startDate',
    ])
    expect(educationIssues({ degree: 'Licence' }).map(({ field }) => field)).toEqual([
      'school',
      'startDate',
    ])
  })

  test('date illisible : le message cite la saisie', () => {
    expect(experienceIssues({ ...complete, endDate: 'fin 2020' })).toEqual([
      {
        field: 'endDate',
        message: '« fin 2020 » n’est pas une date lisible : choisissez une date.',
      },
    ])
  })

  test('date de fin ignorée pour un poste en cours', () => {
    expect(experienceIssues({ ...complete, isCurrent: true, endDate: 'aujourd’hui' })).toEqual([])
  })
})
