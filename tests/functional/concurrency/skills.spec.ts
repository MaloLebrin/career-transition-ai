import EmployeeSkill from '#models/employee_skill'
import Skill from '#models/skill'
import { createCandidate, createOrganization } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Courses sur l'ajout d'une compétence (#226) : `POST /dashboard/candidat/skills`,
 * une connexion par requête, verrous et index uniques réels.
 */
const URL = '/dashboard/candidat/skills'

test.group('Concurrence — compétences (#226)', (group) => {
  group.each.setup(() => truncateDb())

  test('ajouts simultanés dans un cabinet : une seule compétence', async ({ client, assert }) => {
    const organization = await createOrganization()
    const candidates = await Promise.all(
      Array.from({ length: 4 }, () => createCandidate({ organization }))
    )
    const names = [
      'Analyse budgétaire',
      'analyse budgétaire',
      ' Analyse  Budgétaire',
      'ANALYSE budgétaire',
    ]

    const responses = await Promise.all(
      candidates.map(({ user }, index) =>
        client.post(URL).loginAs(user).json({ name: names[index], level: 3 }).redirects(0)
      )
    )

    responses.map((response) => response.assertStatus(302))
    const skills = await Skill.all()
    assert.lengthOf(skills, 1)
    assert.lengthOf(await EmployeeSkill.query().where('skillId', skills[0].id), 4)
  })

  test('double envoi du même candidat : une seule ligne, aucune erreur', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        client.post(URL).loginAs(user).json({ name: 'Excel', level: 4 }).redirects(0)
      )
    )

    responses.map((response) => response.assertStatus(302))
    assert.lengthOf(await EmployeeSkill.query().where('employeeId', employee.id), 1)
  })

  test('même nom dans plusieurs cabinets : une compétence chacun, sans collision de slug', async ({
    client,
    assert,
  }) => {
    const candidates = await Promise.all(Array.from({ length: 4 }, () => createCandidate()))

    const responses = await Promise.all(
      candidates.map(({ user }) =>
        client.post(URL).loginAs(user).json({ name: 'Médiation', level: 2 }).redirects(0)
      )
    )

    responses.map((response) => response.assertStatus(302))
    const skills = await Skill.all()
    assert.lengthOf(new Set(skills.map((skill) => skill.organizationId)), 4)
    assert.lengthOf(skills, 4)
  })
})
