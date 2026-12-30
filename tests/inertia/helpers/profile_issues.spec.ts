import { describe, expect, test } from 'vitest'
import {
  mergeProfileIssues,
  profileFieldId,
  profileIssues,
  type ProfileValues,
  serverProfileIssues,
} from '../../../inertia/helpers/profile_issues'

const experience = (id: number, overrides: object = {}) =>
  ({
    id,
    title: 'Comptable',
    company: 'Fiducial',
    startDate: '2018-01-01',
    endDate: '',
    isCurrent: false,
    description: '',
    ...overrides,
  }) as never

const values = (overrides: Partial<ProfileValues> = {}): ProfileValues => ({
  name: 'Camille Martin',
  currentRole: '',
  targetRole: '',
  summary: '',
  experiences: [],
  educations: [],
  skills: [],
  ...overrides,
})

describe('profileIssues', () => {
  test('profil valide, ligne entièrement vide comprise : rien à corriger', () => {
    const blank = experience(2, { title: '', company: '', startDate: '' })
    expect(profileIssues(values({ experiences: [experience(1), blank] }))).toEqual([])
  })

  test('nom vidé et dates illisibles : un repère par ligne', () => {
    const issues = profileIssues(
      values({
        name: ' ',
        experiences: [experience(7, { startDate: 'été 2018' })],
        educations: [{ id: 9, degree: '', school: '', startDate: '2014-09' } as never],
      })
    )
    expect(issues.map(({ key, tab, context }) => [key, tab, context])).toEqual([
      ['name', 'info', ''],
      ['experiences.7.startDate', 'exp', 'Comptable, Fiducial'],
      ['educations.9.degree', 'exp', 'Formation n° 1'],
      ['educations.9.school', 'exp', 'Formation n° 1'],
    ])
    expect(issues[1].message).toContain('été 2018')
  })
})

describe('serverProfileIssues', () => {
  const submitted = values({
    name: 'x',
    experiences: [experience(1), experience(2, { startDate: '?' })],
    skills: [{ name: 'SQL', level: 3 }],
  })

  test('rattache le rang envoyé à la ligne affichée, même déplacée', () => {
    const current = { ...submitted, experiences: [experience(3), ...submitted.experiences] }
    expect(
      serverProfileIssues({ 'experiences.1.startDate': 'Illisible' }, submitted, current)
    ).toMatchObject([{ key: 'experiences.2.startDate', tab: 'exp', message: 'Illisible' }])
  })

  test('disparaît quand le champ est corrigé ou la ligne retirée', () => {
    const errors = { 'name': 'Trop long', 'experiences.1.startDate': 'Illisible' }
    const fixed = { ...submitted, name: 'Camille', experiences: [experience(1)] }
    expect(serverProfileIssues(errors, submitted, submitted)).toHaveLength(2)
    expect(serverProfileIssues(errors, submitted, fixed)).toEqual([])
  })

  test('compétence et clé inconnue : jamais perdues', () => {
    expect(
      serverProfileIssues({ 'skills.0.name': 'Trop long', 'autre': 'Refusé' }, submitted, submitted)
    ).toEqual([
      { key: 'skills.0.name', tab: 'skills', context: 'SQL', message: 'Trop long' },
      { key: 'autre', tab: null, context: '', message: 'Refusé' },
    ])
  })

  test('rien n’a été envoyé : rien à afficher', () => {
    expect(serverProfileIssues({ name: 'Requis' }, null, submitted)).toEqual([])
  })
})

test('mergeProfileIssues : un message par champ, dans l’ordre des onglets', () => {
  const issue = (key: string, tab: 'info' | 'exp' | null, message: string) => ({
    key,
    tab,
    context: '',
    message,
  })
  expect(
    mergeProfileIssues(
      [issue('experiences.1.title', 'exp', 'local')],
      [
        issue('autre', null, 'serveur'),
        issue('experiences.1.title', 'exp', 'serveur'),
        issue('summary', 'info', 'serveur'),
      ]
    ).map(({ key, message }) => [key, message])
  ).toEqual([
    ['summary', 'serveur'],
    ['experiences.1.title', 'local'],
    ['autre', 'serveur'],
  ])
})

test('profileFieldId : identifiant DOM sans espace', () => {
  expect(profileFieldId('experiences.a b.title')).toBe('profile-experiences.a-b.title')
})
