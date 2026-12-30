import type {
  CareerFieldIssue,
  EducationDraft,
  ExperienceDraft,
} from '#shared/types/employee/career'
import { DateTime } from 'luxon'

/**
 * Règles des lignes de parcours (expériences, formations) saisies par le candidat
 * ou extraites de son CV (#226). Partagées par le formulaire, qui signale les
 * lignes à compléter, et par le validateur serveur, qui les refuse : une ligne
 * commencée n'est jamais écartée en silence.
 */

type RequiredTexts = Record<string, string>

const EXPERIENCE_TEXTS: RequiredTexts = {
  title: 'Indiquez l’intitulé du poste.',
  company: 'Indiquez l’entreprise.',
}

const EDUCATION_TEXTS: RequiredTexts = {
  degree: 'Indiquez le diplôme ou la formation.',
  school: 'Indiquez l’établissement.',
}

/** Texte rogné ; toute autre valeur qu'une chaîne compte comme vide. */
function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Date de parcours lisible : `2019-03` (premier du mois) ou ISO 8601 ; `null` sinon. */
export function parseCareerDate(raw: unknown): DateTime | null {
  const value = text(raw)
  if (!value) return null
  const date = DateTime.fromISO(value)
  return date.isValid ? date : null
}

function unreadableDate(raw: string): string {
  return `« ${raw} » n’est pas une date lisible : choisissez une date.`
}

function itemIssues(item: Record<string, unknown>, texts: RequiredTexts): CareerFieldIssue[] {
  const filled = [...Object.keys(texts), 'startDate', 'endDate', 'description']
  // Ligne ajoutée mais jamais remplie : elle ne contient rien à perdre.
  if (!filled.some((field) => text(item[field]))) return []

  const start = text(item.startDate)
  const end = item.isCurrent === true ? '' : text(item.endDate)
  return [
    ...Object.entries(texts)
      .filter(([field]) => !text(item[field]))
      .map(([field, message]) => ({ field, message })),
    ...(start ? [] : [{ field: 'startDate', message: 'Indiquez la date de début.' }]),
    ...(start && !parseCareerDate(start)
      ? [{ field: 'startDate', message: unreadableDate(start) }]
      : []),
    ...(end && !parseCareerDate(end) ? [{ field: 'endDate', message: unreadableDate(end) }] : []),
  ]
}

/** Champs à corriger d'une expérience ; aucun pour une ligne entièrement vide. */
export function experienceIssues(item: ExperienceDraft): CareerFieldIssue[] {
  return itemIssues(item as Record<string, unknown>, EXPERIENCE_TEXTS)
}

/** Champs à corriger d'une formation ; aucun pour une ligne entièrement vide. */
export function educationIssues(item: EducationDraft): CareerFieldIssue[] {
  return itemIssues(item as Record<string, unknown>, EDUCATION_TEXTS)
}
