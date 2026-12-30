import type { ExtractedCvData } from '#shared/helpers/ai/use_cases/extract_cv_from_markdown'
import type { Education, Experience, Skill } from '../types'

interface CvFields {
  name: string
  currentRole: string
  targetRole?: string
  summary?: string
  skills: Skill[]
  experiences: Experience[]
  educations: Education[]
}

let lastRowId = 0

/** Identifiant local d'une ligne de parcours, unique le temps de la saisie. */
export function newCareerRowId(): number {
  lastRowId = Math.max(lastRowId + 1, Date.now())
  return lastRowId
}

/** Vrai si la lecture n'a rien trouvé d'exploitable : à traiter comme un échec. */
export function isEmptyExtraction(extracted: ExtractedCvData): boolean {
  const { name, currentRole, suggestedTargetRole, summary } = extracted
  const texts = [name, currentRole, suggestedTargetRole, summary]
  const lists = [extracted.skills, extracted.experiences, extracted.educations]
  return !texts.some((value) => value?.trim()) && !lists.some((list) => list?.length)
}

/** Lignes extraites avec un identifiant neuf : ceux de l'IA peuvent se répéter. */
function withRowIds<T extends { id: number }>(rows: { id: unknown }[] | null | undefined): T[] {
  return (rows ?? []).map((row) => ({ ...row, id: newCareerRowId() })) as T[]
}

function orKept<T>(extracted: T[] | null | undefined, kept: T[]): T[] {
  return extracted?.length ? extracted : kept
}

/** Complète la saisie avec le CV lu ; ce que le CV ne donne pas est conservé. */
export function mergeExtractedCv<T extends CvFields>(previous: T, extracted: ExtractedCvData): T {
  return {
    ...previous,
    name: extracted.name || previous.name,
    currentRole: extracted.currentRole || previous.currentRole,
    targetRole: extracted.suggestedTargetRole || previous.targetRole,
    summary: extracted.summary || previous.summary,
    skills: orKept(extracted.skills, previous.skills),
    experiences: orKept(withRowIds<Experience>(extracted.experiences), previous.experiences),
    educations: orKept(withRowIds<Education>(extracted.educations), previous.educations),
  }
}
