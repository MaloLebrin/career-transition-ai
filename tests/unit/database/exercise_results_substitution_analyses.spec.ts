import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import {
  clearSubstitutionAnalyses,
  LEGACY_SUBSTITUTION_TEXT,
} from '#database/migrations/1791000001870_add_unavailable_analysis_status_to_exercise_results'
import type ExerciseResult from '#models/exercise_result'
import {
  EXERCICE_RESULTS_TYPES,
  QUALITATIVE_ANALYSIS_STATUSES,
  qualitativeAnalysisStatusValues,
} from '#shared/constants/exercises'
import { createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

test.group('Migration — textes de substitution enregistrés comme analyses (#225)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('texte exact effacé, date conservée ; toute autre analyse intacte', async ({ assert }) => {
    const { employee } = await createCandidate()
    const row = (type: ExerciseResult['type'], qualitativeAnalysis: string) =>
      ExerciseResultFactory.apply('analyzed')
        .merge({ employeeId: employee.id, type, qualitativeAnalysis })
        .create()
    const substitution = await row(EXERCICE_RESULTS_TYPES.VALUES, LEGACY_SUBSTITUTION_TEXT)
    const real = await row(EXERCICE_RESULTS_TYPES.DISC, 'Votre profil est dominant.')
    const quoting = await row(
      EXERCICE_RESULTS_TYPES.MOTIVATION,
      `${LEGACY_SUBSTITUTION_TEXT} Voici tout de même votre analyse.`
    )
    await substitution.refresh()
    const updatedAt = substitution.updatedAt.toMillis()

    await clearSubstitutionAnalyses(db.connection())

    await Promise.all([substitution, real, quoting].map((result) => result.refresh()))
    assert.isNull(substitution.qualitativeAnalysis)
    assert.isNull(substitution.analyzedAt)
    assert.equal(substitution.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE)
    assert.equal(substitution.updatedAt.toMillis(), updatedAt)
    for (const untouched of [real, quoting]) {
      assert.isNotNull(untouched.qualitativeAnalysis)
      assert.isNotNull(untouched.analyzedAt)
      assert.equal(untouched.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.DONE)
    }
  })

  test('nouvelle demande en cours ou en échec : statut conservé', async ({ assert }) => {
    const { employee } = await createCandidate()
    const row = (type: ExerciseResult['type'], status: 'pending' | 'failed') =>
      ExerciseResultFactory.merge({
        employeeId: employee.id,
        type,
        qualitativeAnalysis: LEGACY_SUBSTITUTION_TEXT,
        qualitativeAnalysisStatus: status,
      }).create()
    const pending = await row(EXERCICE_RESULTS_TYPES.VALUES, 'pending')
    const failed = await row(EXERCICE_RESULTS_TYPES.DISC, 'failed')

    await clearSubstitutionAnalyses(db.connection())

    await Promise.all([pending.refresh(), failed.refresh()])
    assert.deepEqual(
      [pending, failed].map((r) => [r.qualitativeAnalysis, r.qualitativeAnalysisStatus]),
      [
        [null, 'pending'],
        [null, 'failed'],
      ]
    )
  })

  test('la contrainte CHECK accepte chaque statut de l’enum et refuse les autres', async ({
    assert,
  }) => {
    const { employee } = await createCandidate()
    const result = await ExerciseResultFactory.merge({ employeeId: employee.id }).create()
    const setStatus = (status: string) =>
      db.transaction((trx) =>
        trx
          .from('exercise_results')
          .where('id', result.id)
          .update({ qualitative_analysis_status: status })
      )

    for (const status of qualitativeAnalysisStatusValues) await setStatus(status)
    await assert.rejects(() => setStatus('autre'), /qualitative_analysis_status_check/)
  })
})
