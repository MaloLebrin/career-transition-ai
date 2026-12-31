import { EducationFactory } from '#database/factories/education_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { ExperienceFactory } from '#database/factories/experience_factory'
import { SkillFactory } from '#database/factories/skill_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import EmployeeSkill from '#models/employee_skill'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import type User from '#models/user'
import { advisorDocumentsUrl } from '#services/candidate_documents_service'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { createAdvisor, createCandidate, createEmployeeFor } from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { assertNoFieldErrors, inertiaErrors } from '#tests/support/validation'
import { truncateDb } from '#tests/utils/db'
import { countQueries } from '#tests/utils/query_counter'
import { test } from '@japa/runner'

/**
 * Pages qui lisent une fiche entière (#245) : contenu transmis, 404 et nombre de
 * requêtes, relevés avant la sortie des accès Lucid des contrôleurs.
 */
const BASE = '/dashboard/conseiller/employees'

/** Fiche avec une ligne de chaque relation affichée. */
async function fullSheet(advisor: User) {
  const employee = await createEmployeeFor(advisor)
  const skill = await SkillFactory.merge({ organizationId: null, name: 'Budget' }).create()
  await EmployeeSkill.create({ employeeId: employee.id, skillId: skill.id, level: 4 })
  const experience = await ExperienceFactory.merge({ employeeId: employee.id }).create()
  const education = await EducationFactory.merge({ employeeId: employee.id }).create()
  const result = await ExerciseResultFactory.merge({
    employeeId: employee.id,
    type: EXERCICE_RESULTS_TYPES.VALUES,
  }).create()
  const step = await SupportPlanStepFactory.merge({ employeeId: employee.id }).create()
  await SupportPlanStepExercise.create({
    supportPlanStepId: step.id,
    exerciseType: EXERCICE_RESULTS_TYPES.VALUES,
    sortOrder: 0,
  })
  return { employee, skill, experience, education, result, step }
}

type Payload = {
  id: number
  skills: Array<{ name: string; level: number }>
  experiences: Array<{ id: number }>
  educations: Array<{ id: number }>
  exercises: Array<{ id: number }>
  plan: Array<{ id: number; associatedExercises: string[] }>
}

/** Ids et niveaux des relations transmises, comparables d'une page à l'autre. */
function relationsOf(payload: unknown) {
  const { id, skills, experiences, educations, exercises, plan } = payload as Payload
  return {
    id: Number(id),
    skills: skills.map(({ name, level }) => [name, level]),
    experiences: experiences.map((row) => Number(row.id)),
    educations: educations.map((row) => Number(row.id)),
    exercises: exercises.map((row) => Number(row.id)),
    plan: plan.map((row) => [Number(row.id), row.associatedExercises]),
  }
}

function expectedRelations(sheet: Awaited<ReturnType<typeof fullSheet>>) {
  return {
    id: sheet.employee.id,
    skills: [['Budget', 4]],
    experiences: [sheet.experience.id],
    educations: [sheet.education.id],
    exercises: [sheet.result.id],
    plan: [[sheet.step.id, ['VALUES']]],
  }
}

test.group('Conseiller — pages d’une fiche : contenu', (group) => {
  group.each.setup(() => truncateDb())

  test('fiche, profil et exercice transmettent toutes les relations du candidat', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    const sheet = await fullSheet(advisor)

    for (const [path, page] of [
      ['', 'dashboard/conseiller/employees/Detail'],
      ['/profile', 'dashboard/employee/profile/Home'],
      ['/exercises/disc', 'dashboard/shared/exercises/DISC'],
    ]) {
      const response = await client
        .get(`${BASE}/${sheet.employee.id}${path}`)
        .loginAs(advisor)
        .withInertia()
      const props = assertPage(assert, response, page)
      assert.deepEqual(relationsOf(props.employee), expectedRelations(sheet), page)
    }
  })

  test('profil vu par le conseiller : ni droits RGPD ni adresse en attente', async ({
    client,
    assert,
  }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)

    const response = await client
      .get(`${BASE}/${employee.id}/profile`)
      .loginAs(advisor)
      .withInertia()

    const props = assertPage(assert, response, 'dashboard/employee/profile/Home')
    assert.isNull(props.dataRights)
    assert.isNull(props.pendingEmail)
    assert.equal(props.documentsBaseUrl, advisorDocumentsUrl(employee.id))
  })

  test('hors périmètre : page 404 sur la fiche, réponse 404 vide pour le dossier', async ({
    client,
    assert,
  }) => {
    const employee = await createEmployeeFor(await createAdvisor())
    const intruder = await createAdvisor()

    const page = await client.get(`${BASE}/${employee.id}`).loginAs(intruder).withInertia()
    page.assertStatus(404)

    const dossier = await client.get(`${BASE}/${employee.id}/dossier`).loginAs(intruder)
    dossier.assertStatus(404)
    assert.equal(dossier.text(), '')
  })

  test('mise à jour hors périmètre : la saisie est contrôlée d’abord, puis page 404', async ({
    client,
    assert,
  }) => {
    const employee = await createEmployeeFor(await createAdvisor())
    const intruder = await createAdvisor()
    const put = (payload: object) =>
      client
        .put(`${BASE}/${employee.id}`)
        .json(payload)
        .loginAs(intruder)
        .withInertia()
        .redirects(0)

    const invalid = await put({ name: 12 })
    invalid.assertStatus(303)
    assert.deepEqual(Object.keys(inertiaErrors(invalid)), ['name'])

    const refused = await put({ name: 'Autre nom' })
    refused.assertStatus(404)
    const name = employee.name
    await employee.refresh()
    assert.equal(employee.name, name)
  })

  test('enregistrement d’un exercice hors périmètre : 404 avant tout contrôle de la saisie', async ({
    client,
  }) => {
    const employee = await createEmployeeFor(await createAdvisor())
    const intruder = await createAdvisor()

    for (const action of ['draft', 'result']) {
      const response = await client
        .post(`${BASE}/${employee.id}/exercises/disc/${action}`)
        .json({})
        .loginAs(intruder)
        .withInertia()
        .redirects(0)
      response.assertStatus(404)
    }
  })
})

test.group('Conseiller — pages d’une fiche : requêtes plafonnées', (group) => {
  group.each.setup(() => truncateDb())

  test('{path} : {max} requêtes au plus')
    .with([
      { path: '', max: 13 },
      { path: '/profile', max: 15 },
      { path: '/dossier', max: 6 },
      { path: '/exercises', max: 7 },
      { path: '/exercises/disc', max: 13 },
    ])
    .run(async ({ client, assert }, { path, max }) => {
      const advisor = await createAdvisor()
      const { employee } = await fullSheet(advisor)

      const total = await countQueries(() =>
        client.get(`${BASE}/${employee.id}${path}`).loginAs(advisor).withInertia()
      )
      assert.isAtMost(total, max)
    })

  test('mise à jour, brouillon et profil du candidat', async ({ client, assert }) => {
    const advisor = await createAdvisor()
    const { employee } = await fullSheet(advisor)
    const { user } = await createCandidate()

    const update = await countQueries(() =>
      client
        .put(`${BASE}/${employee.id}`)
        .json({ summary: 'Résumé' })
        .loginAs(advisor)
        .withInertia()
        .redirects(0)
    )
    const draft = await countQueries(async () => {
      const response = await client
        .post(`${BASE}/${employee.id}/exercises/disc/draft`)
        .json({
          employeeId: String(employee.id),
          type: EXERCICE_RESULTS_TYPES.DISC,
          data: { step: 1 },
        })
        .loginAs(advisor)
        .withInertia()
        .redirects(0)
      response.assertStatus(302)
      assertNoFieldErrors(assert, response)
    })
    const ownProfile = await countQueries(() =>
      client.get('/dashboard/candidat/profile').loginAs(user).withInertia()
    )

    assert.isAtMost(update, 4)
    assert.isAtMost(draft, 7)
    assert.isAtMost(ownProfile, 17)
  })
})
