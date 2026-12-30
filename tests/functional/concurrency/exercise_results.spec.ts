import { ExerciseAlreadyCompletedError } from '#exceptions/exercise_result_errors'
import ExerciseResult from '#models/exercise_result'
import { ExerciseResultsService } from '#services/exercise_results_service'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import { createCandidate } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { forNoKeyUpdate } from '#utils/row_lock'
import Employee from '#models/employee'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { setTimeout as wait } from 'node:timers/promises'

/**
 * Courses sur les résultats d'exercice (#173) : `saveResult` et `saveDraft`
 * s'exécutent sous le verrou de la fiche, y compris avant le premier résultat.
 * Suite `functional` : une connexion par appel (cf. `licenses.spec.ts`).
 */
const type = EXERCICE_RESULTS_TYPES.SKILL_MAPPING

test.group('Concurrence — résultats d’exercice (#173)', (group) => {
  group.each.setup(() => truncateDb())

  test('deux premiers « Terminer » simultanés : un seul résultat', async ({ assert }) => {
    const { employee } = await createCandidate()
    const service = await app.container.make(ExerciseResultsService)
    const save = () =>
      service.saveResult({
        employeeId: employee.id,
        type,
        status: exerciceResultStatusValues.COMPLETED,
        data: { step: 2 },
      } as any)

    const results = await Promise.allSettled([save(), save()])

    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'fulfilled']
    )
    const rows = await ExerciseResult.query().where('employeeId', employee.id).where('type', type)
    assert.lengthOf(rows, 1)
  })

  test('deux premiers enregistrements en brouillon simultanés : pas de 500, un seul brouillon', async ({
    assert,
  }) => {
    const { employee } = await createCandidate()
    const service = await app.container.make(ExerciseResultsService)
    const save = (n: number) =>
      service.saveResult({
        employeeId: employee.id,
        type,
        status: exerciceResultStatusValues.DRAFT,
        data: { step: 1, n },
      } as any)

    const results = await Promise.allSettled([save(1), save(2)])

    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'fulfilled']
    )
    const rows = await ExerciseResult.query().where('employeeId', employee.id).where('type', type)
    assert.lengthOf(rows, 1)
  })

  test('un brouillon automatique qui croise « Terminer » n’écrase pas le résultat terminé', async ({
    assert,
  }) => {
    const { employee } = await createCandidate()
    const service = await app.container.make(ExerciseResultsService)
    await service.saveDraft({ employeeId: employee.id, type, data: { step: 1 } })
    const draft = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', type)
      .firstOrFail()

    // « Terminer » en cours : fiche verrouillée, résultat passé à `completed`, pas encore validé.
    const trx = await db.transaction()
    await forNoKeyUpdate(Employee.query({ client: trx }).where('id', employee.id)).firstOrFail()
    await ExerciseResult.query({ client: trx })
      .where('id', draft.id)
      .update({
        status: exerciceResultStatusValues.COMPLETED,
        data: JSON.stringify({ step: 2, final: true }),
      })

    const autosave = service.saveDraft({ employeeId: employee.id, type, data: { step: 1, x: 1 } })
    // Refus explicite (#217) : aucune tentative fantôme n'est ouverte.
    const refused = assert.rejects(() => autosave, ExerciseAlreadyCompletedError)
    await wait(150)
    await trx.commit()
    await refused

    await draft.refresh()
    assert.equal(draft.status, exerciceResultStatusValues.COMPLETED)
    // Les réponses finales ne sont pas écrasées par celles du brouillon tardif.
    assert.deepEqual(draft.data, { step: 2, final: true })
    assert.isNull(draft.attemptData)
  })
})
