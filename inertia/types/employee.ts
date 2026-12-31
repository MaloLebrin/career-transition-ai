import type { AppointmentStatus } from '#shared/constants/appointment'
import type { AccountType } from '#shared/constants/b2c'
import { type EmployeeStatus } from '#shared/constants/employee'
import { type ExperienceType } from '#shared/constants/experience'
import type { EmployeeAdvisor } from '#shared/types/employee/advisor'
import { Education } from './Education'
import { ExerciseResult } from './ExerciseResult'
import { Experience } from './Experience'
import { Skill } from './Skill'
import { SupportPlanStep } from './SupportPlanStep'

export interface Employee {
  id: number
  organizationId: number
  advisorId?: number
  /** Conseiller de la fiche, dans la liste de l'admin du cabinet seulement. */
  advisor?: EmployeeAdvisor | null
  name: string
  email: string
  currentRole: string
  targetRole?: string
  skills: Skill[]
  summary?: string
  advisorNotes?: string
  experiences: Experience[]
  educations: Education[]
  status: EmployeeStatus
  onboarded: boolean
  accountType: AccountType
  exercises: ExerciseResult[]
  plan: SupportPlanStep[]
}

export type { EmployeeStatus }

export type EmployeeData = {
  id: number
  organizationId: number
  userId: number
  name: string
  email: string
  currentRole: string
  targetRole: string | null
  summary: string | null
  advisorNotes: string | null
  status: string
  onboarded: boolean
  createdAt: string
  updatedAt: string
  skills: Array<{
    id: number
    name: string
    category: string | null
    level: number
  }>
  exercises: Array<{
    id: number
    type: string
    status: string
    date: string | null
    progressPercent?: number | null
  }>
  plan: Array<{
    id: number
    title?: string | null
    description?: string | null
    instructions?: string | null
    scheduledAt?: string | null
    status?: AppointmentStatus
    locationOrLink?: string | null
    completed: boolean
    associatedExercises?: string[] | null
    isLocked?: boolean
    sortOrder?: number | null
  }>
  experiences: Array<{
    id: number
    title: string
    company: string
    startDate: string
    endDate: string | null
    description: string
    type: ExperienceType | null
    isCurrent: boolean | null
    sortOrder: number | null
  }>
  educations: Array<{
    id: number
    degree: string
    school: string
    startDate: string
    endDate: string | null
    description: string
    isCurrent: boolean | null
    sortOrder: number | null
  }>
  // TODO: use model types to generate this type
}

// Accueil conseiller (#176) : types partagés avec `AdvisorHomeService`.
export type {
  AccompanimentProgress,
  AdvisorHomeProps,
  AdvisorHomeStats,
  UpcomingAppointment,
} from '#shared/types/advisor_home/advisor_home'
