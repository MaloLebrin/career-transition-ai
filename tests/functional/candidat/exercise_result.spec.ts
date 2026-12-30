import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import Notification from '#models/notification'
import {
  EXERCICE_RESULTS_TYPES,
  exerciceResultStatusValues,
  type ExerciceResultType,
} from '#shared/constants/exercises'
import { createAdvisor, createB2cCandidate, createCandidate } from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

/**
 * Page de résultat d'un exercice (#236) — `GET …/exercises/:type/result` — et
 * plan d'action du ciblage — `PUT …/exercises/targeting/actions`.
 */

const PAGE = 'dashboard/candidat/ExerciseResult'
const BASE = '/dashboard/candidat/exercises'
const ACTIONS_URL = `${BASE}/targeting/actions`
const { DISC, MOTIVATION, TARGETING, VALUES } = EXERCICE_RESULTS_TYPES
const SECRET_ANSWER = 'reponse-confidentielle'
const SECRET_ANALYSIS = 'analyse-confidentielle'

const urlOf = (type: string) => `${BASE}/${type}/result`

function resultFor(employee: Employee, type: ExerciceResultType, overrides = {}) {
  return ExerciseResultFactory.merge({
    employeeId: employee.id,
    type,
    data: { answer: SECRET_ANSWER },
    qualitativeAnalysis: SECRET_ANALYSIS,
    ...overrides,
  }).create()
}

/** Ouvre des exercices à un candidat de cabinet par une étape de son plan. */
async function openByPlan(employee: Employee, types: ExerciceResultType[], isLocked = false) {
  const step = await SupportPlanStepFactory.merge({ employeeId: employee.id, isLocked }).create()
  await Promise.all(
    types.map((exerciseType) =>
      SupportPlanStepExerciseFactory.merge({ supportPlanStepId: step.id, exerciseType }).create()
    )
  )
}

test.group('Candidat — résultat d’un exercice (#236)', (group) => {
  group.each.setup(() => truncateDb())

  test('cabinet : résultat et analyse d’un exercice ouvert par une étape', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    await openByPlan(employee, [DISC])
    const { id } = await resultFor(employee, DISC, { duration: 95 })

    const response = await client.get(urlOf(DISC)).loginAs(user).withInertia()

    const props = assertPage(assert, response, PAGE, ['result', 'exerciseTitle', 'analysis'])
    const result = props.result as Record<string, unknown>
    assert.sameMembers(Object.keys(result), [
      'id',
      'type',
      'date',
      'duration',
      'data',
      'qualitativeAnalysis',
    ])
    assert.equal(result.id, id)
    assert.equal(result.type, DISC)
    assert.deepEqual(result.data, { answer: SECRET_ANSWER })
    assert.equal(result.qualitativeAnalysis, SECRET_ANALYSIS)
    assert.equal(props.exerciseTitle, 'Diagnostic DISC')
    assert.isNull(props.analysis)
  })

  test('cabinet : exercice hors étape ouverte → 404, sans contenu', async ({ client, assert }) => {
    const { user, employee } = await createCandidate()
    await openByPlan(employee, [DISC], true)
    await resultFor(employee, DISC)
    await resultFor(employee, VALUES)

    for (const type of [DISC, VALUES]) {
      const response = await client.get(urlOf(type)).loginAs(user).withInertia()
      response.assertStatus(404)
      assert.notInclude(response.text(), SECRET_ANSWER)
    }
  })

  test('résultat d’un autre candidat, brouillon, rien ou type inconnu → 404', async ({
    client,
  }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    const { employee: other } = await createB2cCandidate({ paid: true })
    await resultFor(other, DISC)
    await resultFor(employee, VALUES, { status: exerciceResultStatusValues.DRAFT })

    for (const type of [DISC, VALUES, MOTIVATION, 'inconnu']) {
      const response = await client.get(urlOf(type)).loginAs(user).withInertia()
      response.assertStatus(404)
    }
  })

  test('particulier non payé : exercice du forfait verrouillé, contenu absent de la réponse', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate()
    await resultFor(employee, DISC)

    const response = await client.get(urlOf(DISC)).loginAs(user).withInertia()

    const props = assertPage(assert, response, PAGE)
    const result = props.result as Record<string, unknown>
    assert.isTrue(result.locked)
    assert.deepEqual(result.data, {})
    assert.notProperty(result, 'qualitativeAnalysis')
    assert.isNull(props.analysis)
    assert.notInclude(response.text(), SECRET_ANSWER)
    assert.notInclude(response.text(), SECRET_ANALYSIS)
  })

  test('particulier : exercice gratuit visible sans payer, tout est visible une fois payé', async ({
    client,
    assert,
  }) => {
    const free = await createB2cCandidate()
    await resultFor(free.employee, MOTIVATION)
    const paid = await createB2cCandidate({ paid: true })
    await resultFor(paid.employee, DISC)

    for (const [{ user }, type] of [
      [free, MOTIVATION],
      [paid, DISC],
    ] as const) {
      const response = await client.get(urlOf(type)).loginAs(user).withInertia()
      const { result } = assertPage(assert, response, PAGE) as { result: { data: unknown } }
      assert.deepEqual(result.data, { answer: SECRET_ANSWER })
    }
  })

  test('analyse en échec : état affiché, relançable', async ({ client, assert }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    await ExerciseResultFactory.merge({ employeeId: employee.id, type: DISC })
      .apply('analysisFailed')
      .create()

    const response = await client.get(urlOf(DISC)).loginAs(user).withInertia()

    const { analysis } = assertPage(assert, response, PAGE) as {
      analysis: { status: string }
    }
    assert.isNotNull(analysis)
  })

  test('conseiller : page réservée au candidat', async ({ client, assert }) => {
    const response = await client
      .get(urlOf(DISC))
      .loginAs(await createAdvisor())
      .redirects(0)
    assert.notEqual(response.status(), 200)
  })
})

test.group('Candidat — plan d’action du ciblage (#236)', (group) => {
  group.each.setup(() => truncateDb())

  const action = { id: 'a1', label: 'Envoyer ma candidature', dueDate: '2030-01-15', done: false }
  const targets = [
    { id: 't1', name: 'AFPA', type: 'Entreprise', comment: '' },
    { name: 'Ancienne' },
  ]

  async function candidateWithTargeting() {
    const actor = await createB2cCandidate({ paid: true })
    const result = await ExerciseResultFactory.merge({
      employeeId: actor.employee.id,
      type: TARGETING,
      data: { targets } as any,
      attemptData: { targets: [] } as any,
    })
      .apply('analyzed')
      .create()
    await result.refresh()
    return { ...actor, result }
  }

  test('enregistre les actions sans toucher à l’analyse, à la tentative ni aux dates', async ({
    client,
    assert,
  }) => {
    const { user, result } = await candidateWithTargeting()
    const before = result.serialize()

    const response = await client
      .put(ACTIONS_URL)
      .loginAs(user)
      .json({ target: 'id:t1', actions: [{ ...action, done: true }] })
      .redirects(0)
    response.assertStatus(302)
    // Cible d'un ancien résultat, sans identifiant.
    await client
      .put(ACTIONS_URL)
      .loginAs(user)
      .json({ target: 'index:1', actions: [action] })
      .redirects(0)

    await result.refresh()
    assert.deepEqual(result.serialize(), {
      ...before,
      data: {
        targets: [
          { ...targets[0], actions: [{ ...action, done: true }] },
          { ...targets[1], actions: [action] },
        ],
      },
    })
    assert.lengthOf(await Notification.all(), 0)
  })

  test('refus : saisie invalide, cible inconnue, ciblage non terminé', async ({
    client,
    assert,
  }) => {
    const { user, result } = await candidateWithTargeting()
    const put = (body: object) =>
      client.put(ACTIONS_URL).loginAs(user).header('accept', 'application/json').json(body)

    const invalid = await put({ target: 'id:t1', actions: [{ ...action, label: '' }] })
    invalid.assertStatus(422)
    const unknown = await put({ target: 'id:autre', actions: [action] })
    unknown.assertStatus(404)
    await result.refresh()
    assert.deepEqual(result.data.targets, targets)

    await result.merge({ status: exerciceResultStatusValues.DRAFT }).save()
    const draft = await put({ target: 'id:t1', actions: [action] })
    draft.assertStatus(404)
  })

  test('particulier non payé : écriture refusée', async ({ client, assert }) => {
    const { user, employee } = await createB2cCandidate()
    const result = await resultFor(employee, TARGETING, { data: { targets } })

    const response = await client
      .put(ACTIONS_URL)
      .loginAs(user)
      .json({ target: 'id:t1', actions: [action] })
      .redirects(0)

    response.assertStatus(302)
    await result.refresh()
    assert.deepEqual(result.data.targets, targets)
  })
})
