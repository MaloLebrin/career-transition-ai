import type { CandidateEmployeeDto, ExerciseResultDto } from '#dtos/employee_dto'
import { EXERCICE_RESULTS_TYPES, type ExerciceResultType } from '#shared/constants/exercises'
import { synthesisRoleText } from '#shared/helpers/employee/synthesis_role'
import { rankingExtremes } from '#shared/helpers/exercise/ranking_extremes'
import { targetActions } from '#shared/helpers/exercise/target_actions'
import type {
  CandidateSynthesisEmployee,
  CandidateSynthesisResult,
} from '#shared/types/employee_synthesis/candidate_view'

/** Nombre de figures d'inspiration montrées par le PDF (`charts/values_chart.tsx`). */
export const SYNTHESIS_PEOPLE_COUNT = 6

type Data = Record<string, unknown>

const records = (value: unknown): Data[] =>
  Array.isArray(value)
    ? value.filter((item): item is Data => typeof item === 'object' && item !== null)
    : []

const pick = (data: Data, keys: string[]): Data =>
  Object.fromEntries(keys.filter((key) => key in data).map((key) => [key, data[key]]))

/** Par exercice, les seules données que son graphique du PDF affiche. */
const SHOWN_DATA: Partial<Record<ExerciceResultType, (data: Data) => Data>> = {
  [EXERCICE_RESULTS_TYPES.MOTIVATION]: (data) => ({ ...rankingExtremes(data.ranked) }),
  [EXERCICE_RESULTS_TYPES.VALUES]: (data) => ({
    ...pick(data, ['selectedValues']),
    peopleExercise: records(data.peopleExercise)
      .slice(0, SYNTHESIS_PEOPLE_COUNT)
      .map((person) => pick(person, ['name', 'values'])),
  }),
  [EXERCICE_RESULTS_TYPES.PERSONALITY]: (data) =>
    pick(data, ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'neuroticism']),
  [EXERCICE_RESULTS_TYPES.LIFE_CURVE]: (data) => pick(data, ['points', 'reflection']),
  [EXERCICE_RESULTS_TYPES.DISC]: (data) => pick(data, ['D', 'I', 'S', 'C']),
  [EXERCICE_RESULTS_TYPES.CIRCLE_OF_CONTROL]: (data) => pick(data, ['inControl', 'outControl']),
  [EXERCICE_RESULTS_TYPES.SKILL_MAPPING]: (data) => pick(data, ['jobTitle', 'mapping']),
  [EXERCICE_RESULTS_TYPES.TARGETING]: (data) => ({
    targets: records(data.targets).map((target) => ({
      ...pick(target, ['name', 'type', 'comment', 'advisorComment']),
      actions: targetActions(target),
    })),
  }),
}

function toSynthesisResult(result: ExerciseResultDto): CandidateSynthesisResult {
  const type = result.type.toLowerCase() as ExerciceResultType
  return {
    id: result.id,
    type,
    date: result.date,
    duration: result.duration,
    data: SHOWN_DATA[type]?.((result.data ?? {}) as Data) ?? {},
    qualitativeAnalysis: result.qualitativeAnalysis?.trim() || null,
  }
}

/**
 * Synthèse à l'écran du candidat (#236) : le contenu du PDF partagé, rien de
 * plus. L'appelant a vérifié `candidateCanView`. Résultats retenus : le dernier
 * terminé de chaque type, du plus récent au plus ancien, comme dans le PDF.
 */
export function mapCandidateSynthesis(
  employee: CandidateEmployeeDto,
  shownResultIds: number[]
): CandidateSynthesisEmployee {
  const shown = new Set(shownResultIds)
  return {
    name: employee.name,
    email: employee.email,
    roleText: synthesisRoleText(employee),
    summary: employee.summary?.trim() || null,
    experiences: employee.experiences.map((experience) => ({
      id: experience.id,
      title: experience.title,
      company: experience.company,
      type: experience.type ?? null,
      startDate: experience.startDate,
      endDate: experience.endDate ?? null,
      isCurrent: experience.isCurrent,
      description: experience.description.trim() || null,
    })),
    educations: employee.educations.map((education) => ({
      id: education.id,
      degree: education.degree,
      school: education.school,
      startDate: education.startDate,
      endDate: education.endDate ?? null,
      isCurrent: education.isCurrent,
      description: education.description.trim() || null,
    })),
    skills: employee.skills.map(({ name, level }) => ({ name, level })),
    results: employee.exercises
      .filter(({ id }) => shown.has(id))
      .toSorted((a, b) => b.date.localeCompare(a.date))
      .map(toSynthesisResult),
  }
}
