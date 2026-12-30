import type { EmployeeStatus } from '#shared/constants/employee'

export type CreateEmployeeInput = {
  organizationId: number
  advisorId?: number | null
  name: string
  email: string
  currentRole?: string
  targetRole?: string
  summary?: string
}

export type UpdateEmployeeInput = {
  advisorNotes?: string
  status?: EmployeeStatus
  /** `null` efface le champ, `undefined` le conserve. */
  targetRole?: string | null
  summary?: string | null
  name?: string
  currentRole?: string | null
  onboarded?: boolean
}
