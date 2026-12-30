import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import Notification from '#models/notification'
import type User from '#models/user'
import {
  CANDIDATE_ANALYSIS_MAX_RETRIES,
  EXERCICE_RESULTS_TYPES,
  exerciceResultStatusValues,
  QUALITATIVE_ANALYSIS_STATUSES,
  type ExerciceResultType,
} from '#shared/constants/exercises'
import { createB2cCandidate, createCandidate } from '#tests/support/actors'
import {
  FAKE_ANALYSIS,
  restoreAiProvider,
  swapFakeAiProvider,
  type FakeAiProvider,
} from '#tests/support/fake_ai_provider'
import { truncateDb } from '#tests/utils/db'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'

const BASE = '/dashboard/candidat/exercises'
const { MOTIVATION, VALUES, DISC } = EXERCICE_RESULTS_TYPES

function retry(client: ApiClient, user: User, type: string) {
  return client
    .post(`${BASE}/${type}/analysis/retry`)
    .header('referer', `${BASE}/${type}`)
    .loginAs(user)
    .withInertia()
    .redirects(0)
}

function retryJson(client: ApiClient, user: User, type: string) {
  return client
    .post(`${BASE}/${type}/analysis/retry`)
    .header('Accept', 'application/json')
    .loginAs(user)
    .redirects(0)
}

async function openStep(employee: Employee, type: ExerciceResultType, isLocked = false) {
  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    advisorId: employee.advisorId,
    isLocked,
  }).create()
  await SupportPlanStepExerciseFactory.merge({
    supportPlanStepId: step.id,
    exerciseType: type,
  }).create()
}

function failedResult(employee: Employee, type: ExerciceResultType) {
  return ExerciseResultFactory.apply('analysisFailed')
    .merge({ employeeId: employee.id, type })
    .create()
}

test.group('Candidat — relancer une analyse IA en échec (#225)', (group) => {
  let ai: FakeAiProvider

  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    ai = swapFakeAiProvider()
    return () => restoreAiProvider()
  })

  test('B2B, étape ouverte : relancée, enregistrée et notifiée', async ({ client, assert }) => {
    const { user, employee } = await createCandidate()
    await openStep(employee, VALUES)
    const result = await failedResult(employee, VALUES)

    const response = await retry(client, user, VALUES)

    response.assertStatus(302)
    response.assertHeader('location', `${BASE}/values`)
    assert.equal(response.flashMessage('success'), 'Analyse IA lancée.')
    await result.refresh()
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.DONE)
    assert.lengthOf(await Notification.query().where('user_id', user.id), 1)
  })

  test('particulier, exercice gratuit : l’échec n’a pas consommé l’analyse', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate()
    const result = await failedResult(employee, MOTIVATION)

    const response = await retry(client, user, MOTIVATION)

    assert.equal(response.flashMessage('success'), 'Analyse IA lancée.')
    await result.refresh()
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
    assert.isNotNull(result.analyzedAt)
    assert.lengthOf(ai.prompts, 1)
  })

  test('exercice du forfait non réglé, ou étape verrouillée : refusée', async ({
    client,
    assert,
  }) => {
    const b2c = await createB2cCandidate()
    const b2b = await createCandidate()
    await openStep(b2b.employee, VALUES, true)
    const rows = [await failedResult(b2c.employee, DISC), await failedResult(b2b.employee, VALUES)]

    const unpaid = await retryJson(client, b2c.user, DISC)
    const lockedStep = await retryJson(client, b2b.user, VALUES)

    unpaid.assertStatus(409)
    lockedStep.assertStatus(409)
    assert.lengthOf(ai.prompts, 0)
    for (const row of rows) {
      await row.refresh()
      assert.equal(row.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.FAILED)
    }
  })

  test('nombre maximal de relances atteint : 409, le fournisseur n’est plus appelé', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate()
    const result = await failedResult(employee, MOTIVATION)
    ai.respond = () => {
      throw new Error('Clé sk-secrete refusée par api.fournisseur.test')
    }

    for (let attempt = 1; attempt <= CANDIDATE_ANALYSIS_MAX_RETRIES; attempt++) {
      await retry(client, user, MOTIVATION)
      await result.refresh()
      assert.equal(result.qualitativeAnalysisRetryCount, attempt)
      assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.FAILED)
    }
    const calls = ai.prompts.length
    const refused = await retryJson(client, user, MOTIVATION)

    refused.assertStatus(409)
    assert.include(refused.body().message, 'nombre maximal de relances')
    assert.lengthOf(ai.prompts, calls)
    assert.isNull(result.analyzedAt)
    assert.lengthOf(await Notification.query().where('user_id', user.id), 0)

    const page = await client.get(`${BASE}/${MOTIVATION}`).loginAs(user).withInertia()
    page.assertInertiaPropsContains({ analysis: { status: 'failed', canLaunch: false } })
    assert.notMatch(JSON.stringify(page.body()), /sk-secrete|fournisseur\.test/)
    assert.notInclude(JSON.stringify(page.body()), 'RetryCount')
  })

  test('double clic : une seule relance est lancée et comptée', async ({ client, assert }) => {
    const { user, employee } = await createB2cCandidate()
    const result = await failedResult(employee, MOTIVATION)
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    ai.respond = async () => {
      await gate
      return FAKE_ANALYSIS
    }

    const clicks = [retryJson(client, user, MOTIVATION), retryJson(client, user, MOTIVATION)]
    // La requête refusée répond pendant que l'autre attend encore le fournisseur.
    const first = await Promise.race(clicks)
    first.assertStatus(409)
    release()
    const responses = await Promise.all(clicks)

    assert.sameMembers(
      responses.map((response) => response.status()),
      [302, 409]
    )
    assert.lengthOf(ai.prompts, 1)
    await result.refresh()
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
    assert.equal(result.qualitativeAnalysisRetryCount, 1)
  })

  test('seule sa propre fiche est visée : 404 sans résultat, celui d’un autre reste en échec', async ({
    client,
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    const other = await createB2cCandidate()
    const foreign = await failedResult(other.employee, MOTIVATION)

    const response = await retryJson(client, user, MOTIVATION)
    const unknownType = await retryJson(client, user, 'inconnu')

    response.assertStatus(404)
    unknownType.assertStatus(404)
    await foreign.refresh()
    assert.equal(foreign.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.FAILED)
    assert.lengthOf(ai.prompts, 0)
  })

  test('analyse déjà terminée : refusée, texte conservé', async ({ client, assert }) => {
    const { user, employee } = await createCandidate()
    await openStep(employee, VALUES)
    const result = await ExerciseResultFactory.apply('analyzed')
      .merge({ employeeId: employee.id, type: VALUES, qualitativeAnalysis: 'Vraie analyse' })
      .create()

    const response = await retryJson(client, user, VALUES)

    response.assertStatus(409)
    await result.refresh()
    assert.equal(result.qualitativeAnalysis, 'Vraie analyse')
  })
})

test.group('Candidat — aucun fournisseur IA configuré (#225)', (group) => {
  group.each.setup(() => truncateDb())

  test('exercice terminé : rien n’est annoncé ni enregistré, puis l’analyse se lance une fois le fournisseur configuré', async ({
    client,
    assert,
    cleanup,
  }) => {
    const { user, employee } = await createB2cCandidate()
    const saved = await client
      .post(`${BASE}/${MOTIVATION}/result`)
      .loginAs(user)
      .json({
        type: MOTIVATION,
        status: exerciceResultStatusValues.COMPLETED,
        data: { step: 2 },
        plan: [],
      })
      .redirects(0)

    saved.assertFlashMessage('success', 'Exercice « Analyse Motivations » enregistré.')
    const result = await ExerciseResult.findByOrFail('employeeId', employee.id)
    assert.isNull(result.qualitativeAnalysis)
    assert.isNull(result.analyzedAt)
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE)
    assert.lengthOf(await Notification.query().where('user_id', user.id), 0)

    const page = () => client.get(`${BASE}/${MOTIVATION}`).loginAs(user).withInertia()
    const without = await page()
    without.assertInertiaPropsContains({ analysis: { status: 'unavailable', canLaunch: false } })
    const refused = await retryJson(client, user, MOTIVATION)
    refused.assertStatus(409)
    assert.equal(refused.body().message, 'L’analyse IA n’est pas disponible pour le moment.')

    swapFakeAiProvider()
    cleanup(() => restoreAiProvider())
    const configured = await page()
    configured.assertInertiaPropsContains({ analysis: { status: 'unavailable', canLaunch: true } })
    await retry(client, user, MOTIVATION)
    await result.refresh()
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
    assert.equal(result.qualitativeAnalysisRetryCount, 0)
    const done = await page()
    assert.isNull(done.body().props.analysis)
  })
})
