import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import AnalyzeExerciseQualitativeJob, {
  requestQualitativeAnalysis,
} from '#jobs/analyze_exercise_qualitative_job'
import Notification from '#models/notification'
import { setErrorReporter } from '#services/error_tracking_service'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createOrganization,
} from '#tests/support/actors'
import {
  FAKE_ANALYSIS,
  restoreAiProvider,
  swapFakeAiProvider,
} from '#tests/support/fake_ai_provider'
import { QUEUE_NAMES } from '#utils/queues/queue_names'
import { test } from '@japa/runner'

/** `.env.test` : `AI_PROVIDER=none`, aucun fournisseur configuré. */
test.group('AnalyzeExerciseQualitativeJob — aucun fournisseur IA (#225)', () => {
  async function completed(employeeId: number, data = {}) {
    return ExerciseResultFactory.merge({
      employeeId,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      ...data,
    }).create()
  }

  async function run(exerciseResultId: number) {
    const payload = await requestQualitativeAnalysis(exerciseResultId)
    await AnalyzeExerciseQualitativeJob.dispatch(payload).toQueue(QUEUE_NAMES.ai)
  }

  test('ni texte, ni date, ni notification, ni erreur signalée : analyse indisponible', async ({
    assert,
    cleanup,
  }) => {
    const reports: unknown[] = []
    const previous = setErrorReporter({ capture: (error) => reports.push(error) })
    cleanup(() => {
      setErrorReporter(previous)
    })
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    const result = await completed(employee.id)

    await run(result.id)

    await result.refresh()
    assert.isNull(result.qualitativeAnalysis)
    assert.isNull(result.analyzedAt)
    assert.equal(result.qualitativeAnalysisStatus as string, 'unavailable')
    assert.lengthOf(await Notification.query().whereIn('user_id', [advisor.id, user.id]), 0)
    assert.lengthOf(reports, 0)
  })

  test('particulier : l’analyse gratuite n’est pas consommée', async ({ assert, cleanup }) => {
    const { user, employee } = await createB2cCandidate()
    const result = await completed(employee.id)
    await run(result.id)
    await result.refresh()
    assert.isNull(result.analyzedAt)

    swapFakeAiProvider()
    cleanup(() => restoreAiProvider())
    await run(result.id)

    await result.refresh()
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
    assert.isNotNull(result.analyzedAt)
    assert.lengthOf(await Notification.query().where('user_id', user.id), 1)
  })

  test('une vraie analyse déjà enregistrée reste terminée', async ({ assert }) => {
    const { employee } = await createCandidate()
    const result = await ExerciseResultFactory.apply('analyzed')
      .merge({ employeeId: employee.id, qualitativeAnalysis: 'Analyse précédente' })
      .create()
    await run(result.id)

    await result.refresh()
    assert.equal(result.qualitativeAnalysis, 'Analyse précédente')
    assert.equal(result.qualitativeAnalysisStatus, 'done')
  })
})
