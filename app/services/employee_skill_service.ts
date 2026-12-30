import type Employee from '#models/employee'
import EmployeeSkill from '#models/employee_skill'
import { findOrCreateSkills } from '#services/skills_catalog_service'
import { skillNameKey } from '#shared/helpers/skill_name'
import { onUniqueViolation } from '#utils/unique_violation'
import db from '@adonisjs/lucid/services/db'

export class EmployeeSkillService {
  /**
   * Ajoute une compétence désignée par son nom au candidat, ou met à jour son
   * niveau s'il l'a déjà. Le catalogue global prime (`findOrCreateSkills`, #226).
   */
  async addByName(
    employee: Employee,
    { name, category, level }: { name: string; category?: string | null; level: number }
  ) {
    const skill = await db.transaction(async (trx) => {
      const skills = await findOrCreateSkills(trx, employee.organizationId, [{ name, category }])
      return skills.get(skillNameKey(name))!
    })

    const pivot = { employeeId: employee.id, skillId: skill.id }
    // Double envoi : la ligne créée entre-temps par l'autre requête est mise à jour.
    return onUniqueViolation(
      'employee_skills_employee_id_skill_id_unique',
      (trx) => EmployeeSkill.updateOrCreate(pivot, { level }, { client: trx }),
      () => EmployeeSkill.updateOrCreate(pivot, { level })
    )
  }

  async updateEmployeeSkillLevel({
    employeeId,
    skillId,
    level,
  }: {
    employeeId: number
    skillId: number
    level: number
  }) {
    const employeeSkill = await EmployeeSkill.updateOrCreate(
      {
        employeeId,
        skillId,
      },
      {
        level,
      }
    )

    return employeeSkill
  }

  /**
   * Modifie le niveau d'une ligne pivot `employee_skills` désignée par son id,
   * uniquement si elle appartient au candidat `employeeId` (404 sinon).
   */
  async updateOwnEmployeeSkillLevel({
    employeeId,
    employeeSkillId,
    level,
  }: {
    employeeId: number
    employeeSkillId: number
    level: number
  }) {
    const employeeSkill = await EmployeeSkill.query()
      .where('id', employeeSkillId)
      .where('employeeId', employeeId)
      .firstOrFail()

    employeeSkill.level = level
    await employeeSkill.save()

    return employeeSkill
  }

  async syncSkills(employeeId: number, skills: { skillId: number; level: number }[]) {
    for (const skill of skills) {
      await this.updateEmployeeSkillLevel({
        employeeId,
        skillId: skill.skillId,
        level: skill.level,
      })
    }
  }
}
