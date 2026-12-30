import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import type Employee from '#models/employee'
import EmployeeSynthesis, { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import { EmployeeSynthesisService } from '#services/employee_synthesis_service'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import { createB2cCandidate, createCandidate } from '#tests/support/actors'
import { synthesisContentFingerprint } from '#utils/synthesis_fingerprint'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

const service = new EmployeeSynthesisService()

/** Empreintes lues par le candidat et par le conseiller, qui doivent coïncider. */
async function fingerprint(assert: any, employee: Employee): Promise<string> {
  const scope = { organizationId: employee.organizationId, employeeId: employee.id }
  const candidate = await service.buildForCandidate(scope)
  const advisor = await service.buildForAdvisor(scope)
  assert.equal(advisor.contentFingerprint, candidate.contentFingerprint)
  return candidate.contentFingerprint
}

function synthesisFor(employee: Employee, overrides: Partial<EmployeeSynthesis> = {}) {
  return EmployeeSynthesisFactory.merge({
    organizationId: employee.organizationId,
    employeeId: employee.id,
    shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    expertCommentsShared: 'Commentaire',
    executiveSummaryOverride: 'Résumé',
    ...overrides,
  }).create()
}

test.group('synthesisContentFingerprint (#222)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('change avec chaque contenu repris dans le PDF', async ({ assert }) => {
    const { employee } = await createCandidate()
    const row = await synthesisFor(employee)
    const result = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      data: { answer: 1 },
    }).create()
    const changes = [
      () => row.merge({ expertCommentsShared: 'Commentaire revu' }).save(),
      () => row.merge({ executiveSummaryOverride: null }).save(),
      () => result.merge({ data: { answer: 2 } as any }).save(),
      () => result.merge({ qualitativeAnalysis: 'Analyse' }).save(),
      () => employee.merge({ targetRole: 'Nouvelle cible' }).save(),
      () => employee.merge({ name: 'Nom Corrigé' }).save(),
    ]

    const seen = [await fingerprint(assert, employee)]
    for (const change of changes) {
      await change()
      seen.push(await fingerprint(assert, employee))
    }

    assert.match(seen[0], /^[0-9a-f]{64}$/)
    assert.lengthOf(new Set(seen), changes.length + 1)
  })

  test('stable sans changement, avec une note interne ou un exercice non terminé', async ({
    assert,
  }) => {
    const { employee } = await createCandidate()
    const row = await synthesisFor(employee)
    const before = await fingerprint(assert, employee)

    await row.merge({ expertNotesInternal: 'Note', shareStatus: 'draft' }).save()
    await employee.merge({ advisorNotes: 'Note d’équipe' }).save()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
      status: exerciceResultStatusValues.DRAFT,
    }).create()

    assert.equal(await fingerprint(assert, employee), before)
  })

  test('particulier : les textes de l’expert ne comptent qu’une fois partagés', async ({
    assert,
  }) => {
    const { employee } = await createB2cCandidate({ paid: true })
    const row = await synthesisFor(employee, {
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
    })
    const draft = await fingerprint(assert, employee)

    await row.merge({ expertCommentsShared: 'Brouillon revu' }).save()
    assert.equal(await fingerprint(assert, employee), draft)

    await row.merge({ shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED }).save()
    assert.notEqual(await fingerprint(assert, employee), draft)
  })

  test('ne dépend pas de l’ordre des lignes', async ({ assert }) => {
    const { employee } = await createCandidate()
    const results = await ExerciseResultFactory.merge([
      { employeeId: employee.id, type: EXERCICE_RESULTS_TYPES.VALUES },
      { employeeId: employee.id, type: EXERCICE_RESULTS_TYPES.DISC },
    ]).createMany(2)
    await employee.load((loader) => {
      loader.load('skills').load('experiences').load('educations').load('exerciseResults')
    })
    const texts = { expertCommentsShared: null, executiveSummaryOverride: null }
    const ids = results.map(({ id }) => id)
    const before = synthesisContentFingerprint(employee, texts, ids)

    employee.$setRelated('exerciseResults', [...employee.exerciseResults].reverse() as any)

    assert.equal(synthesisContentFingerprint(employee, texts, ids.toReversed()), before)
  })

  test('change quand une action du ciblage est cochée (#236)', async ({ assert }) => {
    const { employee } = await createCandidate()
    await synthesisFor(employee)
    const target = (done: boolean) => ({
      targets: [{ id: 't1', name: 'AFPA', actions: [{ id: 'a1', label: 'Appeler', done }] }],
    })
    const result = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.TARGETING,
      data: target(false) as any,
    }).create()
    const before = await fingerprint(assert, employee)

    await result.merge({ data: target(true) as any }).save()

    assert.notEqual(await fingerprint(assert, employee), before)
  })
})
