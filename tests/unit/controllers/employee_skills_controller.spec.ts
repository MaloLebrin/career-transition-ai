import { test } from '@japa/runner'
import { errors as lucidErrors } from '@adonisjs/lucid'
import EmployeeSkillsController from '#controllers/employee_skills_controller'
import { addEmployeeSkillValidator } from '#validators/employee_skill/add_employee_skill_validator'
import { updateEmployeeSkillValidator } from '#validators/employee_skill/update_employee_skill_validator'

/** Unit — `EmployeeSkillsController` : services factices injectés par le constructeur. */

const USER = { id: 31 }

type Level = { employeeId: number; skillId: number; level: number }
type OwnLevel = { employeeId: number; employeeSkillId: number; level: number }

class FakeEmployeesService {
  public calls: unknown[] = []
  public error: Error | null = null
  constructor(private employee: { id: number; organizationId: number }) {}

  async getEmployeeForUser(user: unknown) {
    this.calls.push(user)
    if (this.error) throw this.error
    return this.employee
  }
}

class FakeEmployeeSkillService {
  public levelCalls: Level[] = []
  public ownLevelCalls: OwnLevel[] = []
  public addCalls: { employee: unknown; skill: unknown }[] = []
  public error: Error | null = null

  async addByName(employee: unknown, skill: unknown) {
    this.addCalls.push({ employee, skill })
    if (this.error) throw this.error
  }

  async updateEmployeeSkillLevel(input: Level) {
    this.levelCalls.push(input)
    if (this.error) throw this.error
    return input
  }

  async updateOwnEmployeeSkillLevel(input: OwnLevel) {
    this.ownLevelCalls.push(input)
    if (this.error) throw this.error
    return input
  }
}

function makeResponse() {
  return {
    redirectUrl: null as string | null,
    redirect(url: string) {
      this.redirectUrl = url
      return this
    },
  }
}

function makeRequest(payload: unknown) {
  const validators: unknown[] = []
  return {
    validators,
    validateUsing(validator: unknown) {
      validators.push(validator)
      return Promise.resolve(payload)
    },
  }
}

function setup(organizationId: number) {
  const employee = { id: 77, organizationId }
  const skillService = new FakeEmployeeSkillService()
  const employeesService = new FakeEmployeesService(employee)
  const controller = new EmployeeSkillsController(skillService as any, employeesService as any)
  return { employee, skillService, employeesService, controller }
}

test.group('EmployeeSkillsController.store', () => {
  test('ajoute par son nom la compétence à la fiche du candidat connecté', async ({ assert }) => {
    const { employee, skillService, employeesService, controller } = setup(4)
    const payload = { name: 'TypeScript', category: 'Tech', level: 4 }
    const request = makeRequest(payload)
    const response = makeResponse()

    await controller.store({ auth: { user: USER }, request, response } as any)

    assert.deepEqual(request.validators, [addEmployeeSkillValidator])
    assert.deepEqual(employeesService.calls, [USER])
    assert.deepEqual(skillService.addCalls, [{ employee, skill: payload }])
    assert.equal(response.redirectUrl, '/dashboard/candidat/profile')
  })

  test("propage l'erreur si le profil candidat est introuvable", async ({ assert }) => {
    const { skillService, employeesService, controller } = setup(4)
    employeesService.error = new Error('Profil candidat introuvable.')
    const response = makeResponse()

    await assert.rejects(
      () =>
        controller.store({
          auth: { user: USER },
          request: makeRequest({ name: 'Go', level: 3 }),
          response,
        } as any),
      'Profil candidat introuvable.'
    )

    assert.lengthOf(skillService.addCalls, 0)
    assert.isNull(response.redirectUrl)
  })
})

test.group('EmployeeSkillsController.update', () => {
  test('met à jour le niveau de la ligne pivot du candidat connecté', async ({ assert }) => {
    const { employee, skillService, controller } = setup(1)
    const request = makeRequest({ id: 55, level: 5 })
    const response = makeResponse()

    await controller.update({ auth: { user: USER }, request, response } as any)

    assert.deepEqual(request.validators, [updateEmployeeSkillValidator])
    assert.deepEqual(skillService.ownLevelCalls, [
      { employeeId: employee.id, employeeSkillId: 55, level: 5 },
    ])
    assert.equal(response.redirectUrl, '/dashboard/candidat/profile')
  })

  test("propage l'erreur 404 du service (ligne d'un autre candidat)", async ({ assert }) => {
    const { skillService, controller } = setup(1)
    skillService.error = new lucidErrors.E_ROW_NOT_FOUND()
    const response = makeResponse()

    try {
      await controller.update({
        auth: { user: USER },
        request: makeRequest({ id: 999, level: 1 }),
        response,
      } as any)
      assert.fail('update aurait dû lever')
    } catch (error) {
      assert.instanceOf(error, lucidErrors.E_ROW_NOT_FOUND)
    }
    assert.isNull(response.redirectUrl)
  })
})
