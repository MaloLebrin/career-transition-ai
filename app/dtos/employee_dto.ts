import type { EmployeeAdvisor } from '#shared/types/employee/advisor'
import type { AccountType } from '#shared/constants/b2c'
import type { ExerciceResultStatus } from '#shared/constants/exercises'

export type EmployeeStatus = 'active' | 'completed' | 'on-hold'

export type SkillDto = {
  name: string
  level: number
}

export type ExperienceDto = {
  id: number
  title: string
  company: string
  type?: 'CDI' | 'CDD' | 'Alternance' | 'Freelance' | 'Stage'
  startDate: string
  endDate?: string
  isCurrent: boolean
  description: string
}

export type EducationDto = {
  id: number
  degree: string
  school: string
  startDate: string
  endDate?: string
  isCurrent: boolean
  description: string
}

export type ExerciseResultDto = {
  id: number
  type:
    | 'MOTIVATION'
    | 'VALUES'
    | 'PERSONALITY'
    | 'COMPETENCIES'
    | 'LIFE_CURVE'
    | 'CV_ANALYSIS'
    | 'TARGETING'
    | 'DISC'
    | 'CIRCLE_OF_CONTROL'
    | 'SKILL_MAPPING'
  date: string
  duration: number
  data: unknown
  progressPercent?: number
  /** Brouillon ou terminé (#219) : un brouillon ne s'affiche jamais comme un résultat. */
  status: ExerciceResultStatus
  qualitativeAnalysis?: string
  /** #101 : résultat réservé au forfait (B2C non payé) — `data` vidé, score à 0, analyse retirée. */
  locked?: true
  /** #101 : résultat visible mais analyse IA réservée au forfait. */
  analysisLocked?: true
}

export type SupportPlanStepStatus = 'scheduled' | 'completed' | 'cancelled' | 'no_show'

export type SupportPlanStepDto = {
  id: number
  title?: string
  description?: string
  instructions?: string
  dueDate?: string
  scheduledAt?: string
  endedAt?: string
  status: SupportPlanStepStatus
  locationOrLink?: string
  completed: boolean
  notes?: string
  associatedExercises?: ExerciseResultDto['type'][]
  lastUpdated?: string
  isLocked?: boolean
  sortOrder?: number
}

export type EmployeeDto = {
  id: number
  organizationId: number
  advisorId?: number
  /** Conseiller de la fiche, dans la liste de l'admin du cabinet seulement (#230). */
  advisor?: EmployeeAdvisor | null
  name: string
  email: string
  currentRole: string
  targetRole?: string
  skills: SkillDto[]
  summary?: string
  advisorNotes?: string
  experiences: ExperienceDto[]
  educations: EducationDto[]
  status: EmployeeStatus
  onboarded: boolean
  accountType: AccountType
  exercises: ExerciseResultDto[]
  plan: SupportPlanStepDto[]
}

/**
 * Fiche destinée au candidat. `never` (et pas seulement `Omit`) : une fiche
 * d'équipe (`EmployeeDto`) n'est pas assignable à ce type, le typecheck la refuse.
 */
export type CandidateEmployeeDto = Omit<EmployeeDto, 'advisorNotes' | 'plan'> & {
  advisorNotes?: never
  plan: CandidateSupportPlanStepDto[]
}

/** Étape du plan sans ses notes internes, réservées à l'équipe (#218). */
export type CandidateSupportPlanStepDto = Omit<SupportPlanStepDto, 'notes'> & { notes?: never }
