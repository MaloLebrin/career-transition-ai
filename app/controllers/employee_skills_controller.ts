import { EmployeeSkillService } from '#services/employee_skill_service'
import { EmployeesService } from '#services/employees_service'
import { addEmployeeSkillValidator } from '#validators/employee_skill/add_employee_skill_validator'
import { updateEmployeeSkillValidator } from '#validators/employee_skill/update_employee_skill_validator'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

@inject()
export default class EmployeeSkillsController {
  constructor(
    private employeeSkillService: EmployeeSkillService,
    private employeesService: EmployeesService
  ) {}

  public async store({ auth, request, response }: HttpContext) {
    const payload = await request.validateUsing(addEmployeeSkillValidator)
    const employee = await this.employeesService.getEmployeeForUser(auth.user!)
    await this.employeeSkillService.addByName(employee, payload)

    return response.redirect('/dashboard/candidat/profile')
  }

  public async update({ auth, request, response }: HttpContext) {
    const payload = await request.validateUsing(updateEmployeeSkillValidator)
    const employee = await this.employeesService.getEmployeeForUser(auth.user!)

    // `id` désigne la ligne pivot `employee_skills` : limitée au candidat connecté.
    await this.employeeSkillService.updateOwnEmployeeSkillLevel({
      employeeId: employee.id,
      employeeSkillId: payload.id,
      level: payload.level,
    })

    return response.redirect('/dashboard/candidat/profile')
  }
}
