import type Employee from '#models/employee'
import type Skill from '#models/skill'
import type Experience from '#models/experience'
import type Education from '#models/education'
import type SupportPlanStep from '#models/support_plan_step'
import type ExerciseResult from '#models/exercise_result'
import type {
  CandidateEmployeeDto,
  CandidateSupportPlanStepDto,
  EducationDto,
  EmployeeDto,
  ExperienceDto,
  ExerciseResultDto,
  SkillDto,
  SupportPlanStepDto,
} from '#dtos/employee_dto'
import { isExerciceResultType, type ExerciceResultType } from '#shared/constants/exercises'

/**
 * Niveau (1..5) d'une compétence chargée via la relation `employee.skills`.
 * Lucid expose les colonnes pivot préfixées : `pivotColumns(['level'])` → `$extras.pivot_level`.
 * Repli à 3 si le pivot n'a pas été chargé.
 */
export const skillPivotLevel = (skill: Skill): number => {
  const level = Number(skill.$extras.pivot_level ?? 3)
  return Number.isNaN(level) ? 3 : Math.min(5, Math.max(1, level))
}

const mapSkill = (skill: Skill): SkillDto => {
  return {
    name: skill.name,
    level: skillPivotLevel(skill),
  }
}

const mapExperience = (experience: Experience): ExperienceDto => {
  const type = experience.type
  let mappedType: ExperienceDto['type'] | undefined

  switch (type) {
    case 'cdi':
      mappedType = 'CDI'
      break
    case 'cdd':
      mappedType = 'CDD'
      break
    case 'alternance':
      mappedType = 'Alternance'
      break
    case 'freelance':
    case 'independent':
      mappedType = 'Freelance'
      break
    default:
      mappedType = undefined
  }

  return {
    id: experience.id,
    title: experience.title,
    company: experience.company,
    type: mappedType,
    startDate: experience.startDate.toISODate()!,
    endDate: experience.endDate ? experience.endDate.toISODate()! : undefined,
    isCurrent: !!experience.isCurrent,
    description: experience.description ?? '',
  }
}

const mapEducation = (education: Education): EducationDto => {
  return {
    id: education.id,
    degree: education.degree,
    school: education.school,
    startDate: education.startDate.toISODate()!,
    endDate: education.endDate ? education.endDate.toISODate()! : undefined,
    isCurrent: education.isCurrent,
    description: education.description ?? '',
  }
}

/** Un type retiré n'a pas d'équivalent à l'écran : le filtrer avant (`isExerciceResultType`, #228). */
export const exerciceTypeToFront = (type: ExerciceResultType): ExerciseResultDto['type'] =>
  type.toUpperCase() as Uppercase<ExerciceResultType>

/** Exercices associés à une étape, types retirés exclus ; `undefined` s'il n'en reste aucun. */
export const associatedExercisesToFront = (
  exercises: Array<{ exerciseType: string }> | undefined
): ExerciseResultDto['type'][] | undefined => {
  const types = (exercises ?? []).map((exercise) => exercise.exerciseType)
  const mapped = types.filter(isExerciceResultType).map(exerciceTypeToFront)
  return mapped.length > 0 ? mapped : undefined
}

export const mapExerciseResult = (result: ExerciseResult): ExerciseResultDto => {
  return {
    id: result.id,
    type: exerciceTypeToFront(result.type),
    date: result.date ? result.date.toISO()! : new Date().toISOString(),
    duration: result.duration ?? 0,
    data: result.data,
    progressPercent: result.progressPercent ?? undefined,
    status: result.status,
    qualitativeAnalysis: result.qualitativeAnalysis ?? undefined,
  }
}

export const mapSupportPlanStep = (step: SupportPlanStep): SupportPlanStepDto => {
  return {
    id: step.id,
    title: step.title ?? undefined,
    description: step.description ?? undefined,
    instructions: step.instructions ?? undefined,
    dueDate: step.dueDate ? step.dueDate.toISODate() || undefined : undefined,
    scheduledAt: step.scheduledAt ? step.scheduledAt.toISO() || undefined : undefined,
    endedAt: step.endedAt ? step.endedAt.toISO() || undefined : undefined,
    status: step.status,
    locationOrLink: step.locationOrLink ?? undefined,
    completed: step.completed,
    notes: step.notes ?? undefined,
    associatedExercises: associatedExercisesToFront(step.exercises),
    lastUpdated: step.updatedAt.toISO() || undefined,
    isLocked: step.isLocked,
    sortOrder: step.sortOrder ?? undefined,
  }
}

/** Étape destinée au candidat : sans `notes`, champ interne de l'équipe (#218). */
export const mapSupportPlanStepForCandidate = (
  step: SupportPlanStep
): CandidateSupportPlanStepDto => {
  const { notes, ...candidateView } = mapSupportPlanStep(step)
  return candidateView
}

export const mapEmployee = (employee: Employee): EmployeeDto => {
  const experiences = (employee.experiences || []).map(mapExperience)
  const educations = (employee.educations || []).map(mapEducation)
  const skills = (employee.skills || []).map(mapSkill)
  const exercises = (employee.exerciseResults || [])
    .filter((result) => isExerciceResultType(result.type))
    .map(mapExerciseResult)
  const steps = (employee.supportPlanSteps || []).map(mapSupportPlanStep)

  return {
    id: employee.id,
    organizationId: employee.organizationId,
    advisorId: employee.advisorId ?? undefined,
    name: employee.name,
    email: employee.email,
    currentRole: employee.currentRole,
    targetRole: employee.targetRole ?? undefined,
    skills,
    summary: employee.summary ?? undefined,
    advisorNotes: employee.advisorNotes ?? undefined,
    experiences,
    educations,
    status: employee.status,
    onboarded: employee.onboarded,
    accountType: employee.accountType,
    exercises,
    plan: steps,
  }
}

/**
 * Fiche candidat destinée au candidat lui-même : sans les notes du conseiller
 * (`advisorNotes`) ni les notes internes des étapes, réservées à l'équipe.
 */
export const mapEmployeeForCandidate = (employee: Employee): CandidateEmployeeDto => {
  const { advisorNotes, ...candidateView } = mapEmployee(employee)
  return {
    ...candidateView,
    plan: (employee.supportPlanSteps || []).map(mapSupportPlanStepForCandidate),
  }
}
