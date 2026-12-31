import type Education from '#models/education'
import type Experience from '#models/experience'

/** Formation à enregistrer (`EducationService`). */
export type EducationInput = Pick<
  Education,
  'degree' | 'school' | 'startDate' | 'endDate' | 'isCurrent' | 'description' | 'employeeId'
>

/** Expérience à enregistrer (`ExperienceService`). */
export type ExperienceInput = Pick<
  Experience,
  | 'title'
  | 'company'
  | 'type'
  | 'startDate'
  | 'endDate'
  | 'isCurrent'
  | 'description'
  | 'employeeId'
>
