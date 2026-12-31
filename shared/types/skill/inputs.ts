/** Compétence ajoutée à une fiche par son nom (`EmployeeSkillService.addByName`). */
export interface AddSkillByNameInput {
  name: string
  category?: string | null
  level: number
}

/** Niveau d'une compétence du catalogue sur une fiche. */
export interface EmployeeSkillLevelInput {
  employeeId: number
  skillId: number
  level: number
}

/** Niveau d'une ligne `employee_skills` désignée par son id, bornée à la fiche. */
export interface OwnEmployeeSkillLevelInput {
  employeeId: number
  employeeSkillId: number
  level: number
}
