import { educationIssues, experienceIssues } from '#shared/helpers/employee/career_items'
import type { CareerFieldIssue } from '#shared/types/employee/career'
import type { ProfileTab } from '../components/profile/ProfileTabs'
import type { Education, Experience, Skill } from '../types'

/** Valeurs du profil sur lesquelles portent les contrôles. */
export interface ProfileValues {
  name: string
  currentRole: string
  targetRole?: string
  summary?: string
  experiences: Experience[]
  educations: Education[]
  skills: Skill[]
}

/** Champ à corriger : où il se trouve, comment l'atteindre, quoi afficher dessous. */
export interface ProfileIssue {
  /** `name`, ou `experiences.<id de la ligne>.startDate` : suit la ligne si l'ordre change. */
  key: string
  /** Onglet du champ ; `null` pour une erreur sans champ connu. */
  tab: ProfileTab | null
  /** Repère lisible de la ligne (« Comptable, Fiducial »), vide pour un champ d'identité. */
  context: string
  message: string
}

const INFO_FIELDS = ['name', 'currentRole', 'targetRole', 'summary'] as const
type InfoField = (typeof INFO_FIELDS)[number]
type CareerList = 'experiences' | 'educations'
type CareerRow = Experience | Education

const FIELD_ORDER: Record<ProfileTab, number> = { info: 0, exp: 1, skills: 2 }

/** Identifiant DOM stable d'un champ du profil. */
export function profileFieldId(key: string): string {
  return `profile-${key.replace(/\s+/g, '-')}`
}

export function careerFieldKey(list: CareerList, id: number | string, field: string): string {
  return `${list}.${id}.${field}`
}

function rowContext(list: CareerList, row: CareerRow, index: number): string {
  const parts = 'degree' in row ? [row.degree, row.school] : [row.title, row.company]
  const label = parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(', ')
  return label || `${list === 'experiences' ? 'Expérience' : 'Formation'} n° ${index + 1}`
}

function careerIssues<T extends CareerRow>(
  list: CareerList,
  rows: T[],
  issuesOf: (row: T) => CareerFieldIssue[]
): ProfileIssue[] {
  return rows.flatMap((row, index) =>
    issuesOf(row).map(({ field, message }) => ({
      key: careerFieldKey(list, row.id, field),
      tab: 'exp' as const,
      context: rowContext(list, row, index),
      message,
    }))
  )
}

/** Contrôles faits avant l'envoi, avec les mêmes règles que le serveur. */
export function profileIssues(values: ProfileValues): ProfileIssue[] {
  const name = values.name.trim()
    ? []
    : [{ key: 'name', tab: 'info' as const, context: '', message: 'Indiquez votre nom complet.' }]
  return [
    ...name,
    ...careerIssues('experiences', values.experiences, experienceIssues),
    ...careerIssues('educations', values.educations, educationIssues),
  ]
}

function careerServerIssue(
  [list, index, field]: [CareerList, string, string],
  message: string,
  submitted: ProfileValues,
  current: ProfileValues
): ProfileIssue | null {
  const sent = submitted[list][Number(index)]
  const row = (current[list] as CareerRow[]).find((item) => item.id === sent?.id)
  // Ligne retirée ou champ corrigé depuis l'envoi : l'erreur ne s'applique plus.
  if (!sent || !row || row[field as keyof CareerRow] !== sent[field as keyof CareerRow]) return null
  return {
    key: careerFieldKey(list, row.id, field),
    tab: 'exp',
    context: rowContext(list, row, (current[list] as CareerRow[]).indexOf(row)),
    message,
  }
}

function serverIssue(
  key: string,
  message: string,
  submitted: ProfileValues,
  current: ProfileValues
): ProfileIssue | null {
  const [list, index, field] = key.split('.')
  if (INFO_FIELDS.includes(key as InfoField)) {
    const unchanged = submitted[key as InfoField] === current[key as InfoField]
    return unchanged ? { key, tab: 'info', context: '', message } : null
  }
  if ((list === 'experiences' || list === 'educations') && field) {
    return careerServerIssue([list, index, field], message, submitted, current)
  }
  if (list === 'skills') {
    const context = submitted.skills[Number(index)]?.name ?? ''
    return submitted.skills === current.skills ? { key, tab: 'skills', context, message } : null
  }
  return { key, tab: null, context: '', message }
}

/**
 * Erreurs renvoyées par le serveur (`experiences.1.startDate`, par rang dans l'envoi),
 * rattachées aux lignes affichées. Une erreur disparaît dès que son champ change.
 */
export function serverProfileIssues(
  errors: Record<string, string>,
  submitted: ProfileValues | null,
  current: ProfileValues
): ProfileIssue[] {
  if (!submitted) return []
  return Object.entries(errors)
    .map(([key, message]) => serverIssue(key, message, submitted, current))
    .filter((issue) => issue !== null)
}

/** Réunit les contrôles locaux et ceux du serveur : un message par champ, dans l'ordre des onglets. */
export function mergeProfileIssues(local: ProfileIssue[], server: ProfileIssue[]): ProfileIssue[] {
  const known = new Set(local.map((issue) => issue.key))
  const rank = (issue: ProfileIssue) => (issue.tab ? FIELD_ORDER[issue.tab] : 3)
  return [...local, ...server.filter((issue) => !known.has(issue.key))].sort(
    (a, b) => rank(a) - rank(b)
  )
}
