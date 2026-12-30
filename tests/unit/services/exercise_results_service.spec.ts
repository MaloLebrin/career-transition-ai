import app from '@adonisjs/core/services/app'
import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import Organization from '#models/organization'
import SupportPlanStep from '#models/support_plan_step'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import {
  awaitsQualitativeAnalysisInline,
  ExerciseResultsService,
} from '#services/exercise_results_service'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { B2C_FREE_EXERCISE_TYPES } from '#shared/constants/b2c'
import {
  CANDIDATE_ANALYSIS_MAX_RETRIES,
  EXERCICE_RESULTS_TYPES,
  EXERCISE_DRAFT_ORIGINS,
  exerciceResultStatusValues,
  QUALITATIVE_ANALYSIS_STATUSES,
} from '#shared/constants/exercises'
import { getExerciseProgressByType } from '#shared/helpers/exercise_progress'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  ExerciseAlreadyCompletedError,
  ExerciseResultNotFoundError,
  QualitativeAnalysisInProgressError,
  QualitativeAnalysisNotRetryableError,
  QualitativeAnalysisUnavailableError,
} from '#exceptions/exercise_result_errors'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createEmployeeFor,
  createInHouseExpert,
  createOrganization,
} from '#tests/support/actors'
import {
  FAKE_ANALYSIS,
  restoreAiProvider,
  swapFakeAiProvider,
} from '#tests/support/fake_ai_provider'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('ExerciseResultsService', (group) => {
  group.each.setup(() => {
    swapFakeAiProvider()
    return () => restoreAiProvider()
  })
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test("l'analyse synchrone n'est pas attendue hors des tests", ({ assert }) => {
    assert.isFalse(awaitsQualitativeAnalysisInline('sync', false))
    assert.isTrue(awaitsQualitativeAnalysisInline('sync', true))
    assert.isTrue(awaitsQualitativeAnalysisInline('database', false))
    assert.isTrue(awaitsQualitativeAnalysisInline('database', true))
  })
  test('saveResult creates exercise result and updates plan', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const org = await Organization.create({
      name: 'Exercise Org',
      slug: `exercise-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'Exercise Candidate',
      email: 'exercise@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: 'Résumé',
      advisorNotes: null,
      status: 'active',
      onboarded: false,
    })

    const step = await SupportPlanStep.create({
      employeeId: employee.id,
      advisorId: null,
      title: 'Étape exercice',
      description: 'Faire un exercice',
      instructions: null,
      dueDate: DateTime.fromISO('2025-01-10'),
      scheduledAt: null,
      endedAt: null,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      locationOrLink: null,
      completed: false,
      notes: null,
      sortOrder: 1,
      isLocked: false,
    })

    await SupportPlanStepExercise.create({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.MOTIVATION,
      sortOrder: 0,
    })

    const { employee: dto, analysisQueued } = await service.saveResult({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      status: exerciceResultStatusValues.COMPLETED,
      date: '2025-01-05',
      duration: 30,
      data: { foo: 'bar' },
      plan: [
        {
          id: step.id,
          completed: true,
          lastUpdated: DateTime.fromISO('2025-01-05T10:00:00').toISO() || undefined,
        },
      ],
    })

    assert.isTrue(analysisQueued)
    assert.equal(dto.id, employee.id)
    assert.lengthOf(dto.exercises, 1)
    assert.equal(dto.exercises[0].type, 'MOTIVATION')
    // Le score n'est plus fourni par le client (#168) : rien n'est enregistré.
    assert.notProperty(dto.exercises[0], 'quantitativeScore')
    assert.lengthOf(dto.plan, 1)
    assert.isTrue(dto.plan[0].completed)

    const stored = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', EXERCICE_RESULTS_TYPES.MOTIVATION)
      .first()

    assert.isNotNull(stored)
    assert.isAtLeast(stored!.progressPercent ?? 0, 0)
    assert.isAtMost(stored!.progressPercent ?? 0, 100)
    assert.equal(stored!.status, exerciceResultStatusValues.COMPLETED)
    assert.equal(stored!.progressPercent, 100)
  })

  test('saveResult marks a step completed only when all associated exercises are completed', async ({
    assert,
  }) => {
    const service = await app.container.make(ExerciseResultsService)
    const org = await Organization.create({
      name: 'Multi Exercise Org',
      slug: `multi-exercise-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'Multi Exercise Candidate',
      email: 'multi-exercise@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: 'Résumé',
      advisorNotes: null,
      status: 'active',
      onboarded: false,
    })

    const step = await SupportPlanStep.create({
      employeeId: employee.id,
      advisorId: null,
      title: 'RDV multi-exercices',
      description: 'Contient plusieurs exercices',
      instructions: null,
      dueDate: DateTime.fromISO('2025-01-10'),
      scheduledAt: null,
      endedAt: null,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      locationOrLink: null,
      completed: false,
      notes: null,
      sortOrder: 1,
      isLocked: false,
    })

    await SupportPlanStepExercise.create({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.MOTIVATION,
      sortOrder: 0,
    })
    await SupportPlanStepExercise.create({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.DISC,
      sortOrder: 1,
    })

    await service.saveResult({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      status: exerciceResultStatusValues.COMPLETED,
      date: '2025-01-05',
      duration: 30,
      data: { foo: 'bar' },
      plan: [{ id: step.id, completed: true }],
    })

    const stepAfterFirst = await SupportPlanStep.findOrFail(step.id)
    assert.isFalse(stepAfterFirst.completed)

    await service.saveResult({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
      status: exerciceResultStatusValues.COMPLETED,
      date: '2025-01-06',
      duration: 20,
      data: { answers: [] },
      qualitativeAnalysis: '',
      plan: [{ id: step.id, completed: true }],
    })

    const stepAfterSecond = await SupportPlanStep.findOrFail(step.id)
    assert.isTrue(stepAfterSecond.completed)
  })

  test('saveDraft creates or updates draft result', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const org = await Organization.create({
      name: 'Draft Org',
      slug: `draft-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'Draft Candidate',
      email: 'draft@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: 'Résumé',
      advisorNotes: null,
      status: 'active',
      onboarded: false,
    })

    await service.saveDraft({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      data: { foo: 'bar' },
    })

    let stored = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', EXERCICE_RESULTS_TYPES.MOTIVATION)
      .first()

    assert.isNotNull(stored)
    assert.equal(stored!.status, 'draft')
    assert.equal((stored!.data as any).foo, 'bar')
    assert.isAtLeast(stored!.progressPercent ?? 0, 0)
    assert.isAtMost(stored!.progressPercent ?? 0, 100)

    await service.saveDraft({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      data: { foo: 'baz' },
    })

    stored = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', EXERCICE_RESULTS_TYPES.MOTIVATION)
      .first()

    assert.isNotNull(stored)
    assert.equal(stored!.status, 'draft')
    assert.equal((stored!.data as any).foo, 'baz')
    assert.isAtLeast(stored!.progressPercent ?? 0, 0)
    assert.isAtMost(stored!.progressPercent ?? 0, 100)
  })

  test('saveDraft is safe under concurrent calls (one draft per employee + type)', async ({
    assert,
  }) => {
    const service = await app.container.make(ExerciseResultsService)
    const org = await Organization.create({
      name: 'Concurrent Draft Org',
      slug: `concurrent-draft-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'Concurrent Draft Candidate',
      email: 'concurrent-draft@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: 'Résumé',
      advisorNotes: null,
      status: 'active',
      onboarded: false,
    })

    const type = EXERCICE_RESULTS_TYPES.SKILL_MAPPING

    const r1 = service.saveDraft({
      employeeId: employee.id,
      type,
      data: { foo: 'a' },
    })
    const r2 = service.saveDraft({
      employeeId: employee.id,
      type,
      data: { foo: 'b' },
    })

    await Promise.all([r1, r2])

    const drafts = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', type)
      .andWhere('status', 'draft')

    assert.equal(drafts.length, 1)
    assert.equal(drafts[0].employeeId, employee.id)
    assert.equal(drafts[0].type, type)
  })

  test('saveDraft does not downgrade a completed result', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const org = await Organization.create({
      name: 'No Downgrade Org',
      slug: `no-downgrade-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'No Downgrade Candidate',
      email: 'no-downgrade@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: 'Résumé',
      advisorNotes: null,
      status: 'active',
      onboarded: false,
    })

    const completedData = { points: [{ year: 2020, satisfaction: 8, label: 'A' }] }

    await ExerciseResult.create({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.LIFE_CURVE,
      status: exerciceResultStatusValues.COMPLETED,
      date: DateTime.fromISO('2026-03-01'),
      duration: 60,
      data: completedData,
      qualitativeAnalysis: 'Analyse',
    })

    // Refus explicite (#217) : l'appelant sait que rien n'a été enregistré.
    await assert.rejects(
      () =>
        service.saveDraft({
          employeeId: employee.id,
          type: EXERCICE_RESULTS_TYPES.LIFE_CURVE,
          data: { points: [] },
        }),
      ExerciseAlreadyCompletedError
    )

    const stored = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', EXERCICE_RESULTS_TYPES.LIFE_CURVE)
      .first()

    assert.isNotNull(stored)
    assert.equal(stored!.status, exerciceResultStatusValues.COMPLETED)
    assert.deepEqual(stored!.data, completedData)
    assert.equal(stored!.qualitativeAnalysis, 'Analyse')
  })

  test('findSavedState returns null when no draft and dto when exists', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const org = await Organization.create({
      name: 'FetchDraft Org',
      slug: `fetch-draft-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'Fetch Draft Candidate',
      email: 'fetch-draft@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: 'Résumé',
      advisorNotes: null,
      status: 'active',
      onboarded: false,
    })

    const read = async () => {
      const state = await service.findSavedState(employee.id, EXERCICE_RESULTS_TYPES.MOTIVATION)
      return state.initialDraft
    }
    assert.isNull(await read())

    await service.saveDraft({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      data: { foo: 'bar' },
    })

    const draft = await read()

    assert.isNotNull(draft)
    assert.equal(draft!.employeeId, employee.id)
    assert.equal(draft!.type, EXERCICE_RESULTS_TYPES.MOTIVATION)
    assert.equal((draft!.data as any).foo, 'bar')
    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', EXERCICE_RESULTS_TYPES.MOTIVATION)
      .first()

    assert.isNotNull(row)
    assert.isAtLeast(row!.progressPercent ?? 0, 0)
    assert.isAtMost(row!.progressPercent ?? 0, 100)
    assert.isString(draft!.lastUpdated)
  })

  test('saveResult completed runs qualitative analysis job (QUEUE_DRIVER=sync)', async ({
    assert,
  }) => {
    const service = await app.container.make(ExerciseResultsService)
    const org = await Organization.create({
      name: 'AI Hook Org',
      slug: `ai-hook-org-${Date.now()}`,
      logoUrl: null,
    })

    const employee = await Employee.create({
      organizationId: org.id,
      advisorId: null,
      userId: null,
      name: 'AI Candidate',
      email: 'ai-candidate@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: 'Résumé',
      advisorNotes: null,
      status: 'active',
      onboarded: false,
    })

    const step = await SupportPlanStep.create({
      employeeId: employee.id,
      advisorId: null,
      title: 'Étape',
      description: '',
      instructions: null,
      dueDate: DateTime.fromISO('2025-01-10'),
      scheduledAt: null,
      endedAt: null,
      status: APPOINTMENTS_STATUSES.SCHEDULED,
      locationOrLink: null,
      completed: false,
      notes: null,
      sortOrder: 1,
      isLocked: false,
    })

    await SupportPlanStepExercise.create({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.DISC,
      sortOrder: 0,
    })

    await service.saveResult({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
      status: exerciceResultStatusValues.COMPLETED,
      date: '2025-01-05',
      duration: 20,
      data: { answers: [] },
      qualitativeAnalysis: '',
      plan: [{ id: step.id, completed: true }],
    })

    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .andWhere('type', EXERCICE_RESULTS_TYPES.DISC)
      .first()

    assert.isNotNull(row)
    assert.isString(row!.qualitativeAnalysis)
    assert.isAbove(row!.qualitativeAnalysis!.length, 5)
  })
})

/**
 * Politique d'analyse IA B2C (#100). Queue `sync` + fournisseur simulé : quand
 * le job est lancé, `qualitativeAnalysis` est rempli dans la foulée.
 */
test.group('ExerciseResultsService.saveResult — politique IA B2C (#100)', (group) => {
  group.each.setup(() => {
    swapFakeAiProvider()
    return () => restoreAiProvider()
  })
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  function completed(type: string) {
    return {
      type: type as any,
      status: exerciceResultStatusValues.COMPLETED,
      date: '2026-01-05',
      duration: 30,
      data: { step: 2 },
      plan: [],
    }
  }

  test('exercice gratuit : analysé une seule fois', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()

    await service.saveResult({
      employeeId: employee.id,
      ...completed(EXERCICE_RESULTS_TYPES.VALUES),
    })
    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', EXERCICE_RESULTS_TYPES.VALUES)
      .firstOrFail()
    assert.isNotNull(row.qualitativeAnalysis)

    row.qualitativeAnalysis = 'Première analyse'
    await row.save()
    await service.saveResult({
      employeeId: employee.id,
      ...completed(EXERCICE_RESULTS_TYPES.VALUES),
    })

    await row.refresh()
    assert.equal(row.qualitativeAnalysis, 'Première analyse')
  })

  test('exercice verrouillé (non payé) : jamais analysé', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()

    await service.saveResult({ employeeId: employee.id, ...completed(EXERCICE_RESULTS_TYPES.DISC) })

    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', EXERCICE_RESULTS_TYPES.DISC)
      .firstOrFail()
    assert.isNull(row.qualitativeAnalysis)
  })

  test('forfait payé : analysé à chaque résultat', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate({ paid: true })
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
      status: exerciceResultStatusValues.COMPLETED,
      qualitativeAnalysis: 'Ancienne analyse',
    }).create()

    await service.saveResult({ employeeId: employee.id, ...completed(EXERCICE_RESULTS_TYPES.DISC) })

    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', EXERCICE_RESULTS_TYPES.DISC)
      .firstOrFail()
    assert.notEqual(row.qualitativeAnalysis, 'Ancienne analyse')
  })

  test('B2B : relancé même si une analyse existe (comportement inchangé)', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createCandidate()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      status: exerciceResultStatusValues.COMPLETED,
      qualitativeAnalysis: 'Ancienne analyse',
    }).create()

    await service.saveResult({
      employeeId: employee.id,
      ...completed(EXERCICE_RESULTS_TYPES.MOTIVATION),
    })

    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', EXERCICE_RESULTS_TYPES.MOTIVATION)
      .firstOrFail()
    assert.notEqual(row.qualitativeAnalysis, 'Ancienne analyse')
  })
})

test.group('ExerciseResultsService.saveResult — champs réservés au serveur (#168)', (group) => {
  group.each.setup(() => {
    swapFakeAiProvider()
    return () => restoreAiProvider()
  })
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  /** Entrée non typée : simule un appelant qui ferait passer les champs retirés. */
  function forgedInput(employeeId: number, type: string) {
    return {
      employeeId,
      type: type as any,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 2 },
      plan: [],
      qualitativeAnalysis: 'Analyse forgée',
    } as Parameters<ExerciseResultsService['saveResult']>[0]
  }

  test('création : analyse forgée ignorée, l’analyse gratuite est produite par le job', async ({
    assert,
  }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()

    await service.saveResult(forgedInput(employee.id, EXERCICE_RESULTS_TYPES.VALUES))

    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', EXERCICE_RESULTS_TYPES.VALUES)
      .firstOrFail()
    assert.isNotNull(row.qualitativeAnalysis)
    assert.notEqual(row.qualitativeAnalysis, 'Analyse forgée')
  })

  test('mise à jour, mêmes réponses : analyse existante conservée', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()
    const row = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 2 },
      qualitativeAnalysis: 'Analyse du job',
    })
      .apply('analyzed')
      .create()

    await service.saveResult(forgedInput(employee.id, EXERCICE_RESULTS_TYPES.VALUES))

    await row.refresh()
    assert.equal(row.qualitativeAnalysis, 'Analyse du job')
  })

  test('B2C gratuit, réponses modifiées : ancienne analyse effacée, pas de seconde analyse', async ({
    assert,
  }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()
    const row = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 2, ranking: ['a', 'b'] },
      qualitativeAnalysis: 'Analyse des anciennes réponses',
    })
      .apply('analyzed')
      .create()
    const analyzedAt = row.analyzedAt!.toISO()

    await service.saveResult(forgedInput(employee.id, EXERCICE_RESULTS_TYPES.VALUES))

    await row.refresh()
    assert.isNull(row.qualitativeAnalysis)
    // Le marqueur reste : l'analyse gratuite est consommée.
    assert.equal(row.analyzedAt?.toISO(), analyzedAt)
  })

  test('B2B, réponses modifiées : l’analyse est refaite sur les nouvelles réponses', async ({
    assert,
  }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createCandidate()
    const row = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.MOTIVATION,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 2, answers: { autonomie: 5 } },
      qualitativeAnalysis: 'Analyse des anciennes réponses',
    })
      .apply('analyzed')
      .create()

    await service.saveResult(forgedInput(employee.id, EXERCICE_RESULTS_TYPES.MOTIVATION))

    await row.refresh()
    assert.isNotNull(row.qualitativeAnalysis)
    assert.notEqual(row.qualitativeAnalysis, 'Analyse des anciennes réponses')
  })

  test('réponses identiques à l’ordre des clés près : analyse conservée', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()
    const row = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      status: exerciceResultStatusValues.COMPLETED,
      data: { b: [1, 2], a: { y: 1, x: 2 } },
      qualitativeAnalysis: 'Analyse du job',
    })
      .apply('analyzed')
      .create()

    await service.saveResult({
      ...forgedInput(employee.id, EXERCICE_RESULTS_TYPES.VALUES),
      data: { a: { x: 2, y: 1 }, b: [1, 2] },
    })

    await row.refresh()
    assert.equal(row.qualitativeAnalysis, 'Analyse du job')
  })

  test('exercice verrouillé : aucune analyse, même forgée', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()

    await service.saveResult(forgedInput(employee.id, EXERCICE_RESULTS_TYPES.DISC))

    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', EXERCICE_RESULTS_TYPES.DISC)
      .firstOrFail()
    assert.isNull(row.qualitativeAnalysis)
  })
})

test.group('ExerciseResultsService.findSavedState (#100)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('sans historique : rien, progression 0', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createCandidate()

    const state = await service.findSavedState(employee.id, EXERCICE_RESULTS_TYPES.VALUES)

    assert.deepEqual(state, { initialDraft: null, exerciseProgressPercent: 0 })
  })

  test('le brouillon prime sur le résultat terminé', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createCandidate()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 1, profile: 'D' },
    }).create()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
      status: exerciceResultStatusValues.DRAFT,
      date: null,
      data: { step: 1, answers: [1] },
    }).create()

    const state = await service.findSavedState(employee.id, EXERCICE_RESULTS_TYPES.DISC)

    assert.deepEqual(state.initialDraft?.data, { step: 1, answers: [1] })
    assert.equal(state.initialDraft?.employeeId, employee.id)
    assert.equal(state.initialDraft?.type, EXERCICE_RESULTS_TYPES.DISC)
  })

  test('sans brouillon : résultat terminé pré-rempli à l’étape 2, progression 100', async ({
    assert,
  }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createCandidate()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 1, profile: 'D' },
    }).create()

    const state = await service.findSavedState(employee.id, EXERCICE_RESULTS_TYPES.DISC)

    assert.deepEqual(state.initialDraft?.data, { step: 2, profile: 'D' })
    assert.equal(state.exerciseProgressPercent, 100)
  })
})

test.group('ExerciseResultsService — contournement de l’analyse gratuite (M5)', (group) => {
  group.each.setup(() => {
    swapFakeAiProvider()
    return () => restoreAiProvider()
  })
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('completed → draft → saveDraft ne rouvre pas le droit à une analyse', async ({ assert }) => {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()
    const type = EXERCICE_RESULTS_TYPES.VALUES
    const base = { employeeId: employee.id, type, plan: [] }

    await service.saveResult({
      ...base,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 2 },
    })
    const row = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', type)
      .firstOrFail()
    assert.isNotNull(row.qualitativeAnalysis)
    const analyzedAt = row.analyzedAt?.toISO()
    assert.isDefined(analyzedAt)

    await service.saveResult({
      ...base,
      status: exerciceResultStatusValues.DRAFT,
      data: { step: 1 },
    })
    await service.saveDraft({ employeeId: employee.id, type, data: { step: 1, edit: true } })
    await row.refresh()
    // Réponses modifiées (#168) : l'ancien texte est effacé, le marqueur reste.
    assert.isNull(row.qualitativeAnalysis)
    assert.equal(row.analyzedAt?.toISO(), analyzedAt)

    await service.saveResult({
      ...base,
      status: exerciceResultStatusValues.COMPLETED,
      data: { step: 2 },
    })
    await row.refresh()
    // Pas de seconde analyse gratuite.
    assert.isNull(row.qualitativeAnalysis)
    assert.equal(row.analyzedAt?.toISO(), analyzedAt)
  })
})

test.group('ExerciseResultsService — plan d’action du ciblage (#236)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  const type = EXERCICE_RESULTS_TYPES.TARGETING
  const action = { id: 'a1', label: 'Appeler', dueDate: null, done: true }
  const target = { id: 't1', name: 'AFPA', type: 'Entreprise', comment: 'Proche' }

  async function targetingWithActions() {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createCandidate()
    const result = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type,
      data: { targets: [target] } as any,
    })
      .apply('analyzed')
      .create()
    await service.updateTargetActions({
      employeeId: employee.id,
      target: 'id:t1',
      actions: [action],
    })
    await result.refresh()
    return { service, employee, result }
  }

  const save = (service: ExerciseResultsService, employeeId: number, targets: unknown[]) =>
    service.saveResult({
      employeeId,
      type,
      status: exerciceResultStatusValues.COMPLETED,
      data: { targets } as any,
      plan: [],
    })

  test('mêmes cibles revalidées : actions conservées, celles du client ignorées', async ({
    assert,
  }) => {
    const { service, employee, result } = await targetingWithActions()
    await save(service, employee.id, [{ ...target, actions: [{ ...action, label: 'Forgée' }] }])

    await result.refresh()
    assert.deepEqual(result.data.targets, [{ ...target, actions: [action] }])
  })

  test('les actions ne périment pas l’analyse : elle reste la même', async ({ assert }) => {
    // Particulier sur exercice hors forfait : aucune analyse n'est relancée par le job.
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createB2cCandidate()
    const result = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type,
      data: { targets: [{ ...target, actions: [action] }] } as any,
      qualitativeAnalysis: 'Analyse d’origine',
    }).create()
    await save(service, employee.id, [target])

    await result.refresh()
    assert.equal(result.qualitativeAnalysis, 'Analyse d’origine')
  })

  test('reprise et tentative : le plan d’action ne passe pas par l’outil', async ({ assert }) => {
    const { service, employee, result } = await targetingWithActions()
    const { initialDraft } = await service.findSavedState(employee.id, type)
    assert.notInclude(JSON.stringify(initialDraft), action.label)

    await service.saveDraft({
      employeeId: employee.id,
      type,
      data: { targets: [{ ...target, actions: [action] }] } as any,
      newAttempt: true,
    })
    await result.refresh()
    assert.deepEqual(result.attemptData, { targets: [target] } as any)
    assert.deepEqual(result.data.targets, [{ ...target, actions: [action] }])
  })
})

test.group('ExerciseResultsService — nouvelle tentative (#217)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  const type = EXERCICE_RESULTS_TYPES.PERSONALITY
  const answers = {
    openness: 8,
    conscientiousness: 5,
    extraversion: 5,
    agreeableness: 5,
    neuroticism: 5,
  }

  async function completedExercise() {
    const service = await app.container.make(ExerciseResultsService)
    const { employee } = await createCandidate()
    const result = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type,
      data: answers,
    })
      .apply('analyzed')
      .create()
    await result.refresh()
    return { service, employee, result }
  }

  test('la tentative s’écrit à part : résultat, analyse, dates et progression intacts', async ({
    assert,
  }) => {
    const { service, employee, result } = await completedExercise()
    const before = result.serialize()

    await service.saveDraft({ employeeId: employee.id, type, data: {}, newAttempt: true })
    // Une fois la tentative ouverte, les enregistrements suivants la mettent à jour.
    await service.saveDraft({ employeeId: employee.id, type, data: { openness: 1 } })

    await result.refresh()
    assert.deepEqual(result.serialize(), before)
    assert.deepEqual(result.attemptData, { openness: 1 })
    assert.isNotNull(result.attemptUpdatedAt)
    const rows = await ExerciseResult.query().where('employeeId', employee.id)
    assert.lengthOf(rows, 1)
    assert.equal(getExerciseProgressByType(rows)[type], 100)
  })

  test('reprise : résultat terminé, puis tentative, jamais annoncée à 100 %', async ({
    assert,
  }) => {
    const { service, employee } = await completedExercise()
    const opened = await service.findSavedState(employee.id, type)
    assert.equal(opened.initialDraft?.origin, EXERCISE_DRAFT_ORIGINS.COMPLETED)
    assert.equal(opened.exerciseProgressPercent, 100)

    await service.saveDraft({ employeeId: employee.id, type, data: answers, newAttempt: true })
    const resumed = await service.findSavedState(employee.id, type)
    assert.equal(resumed.initialDraft?.origin, EXERCISE_DRAFT_ORIGINS.ATTEMPT)
    assert.deepEqual(resumed.initialDraft?.data, answers)
    assert.equal(resumed.exerciseProgressPercent, 99)
  })

  test('« Recommencer » enregistre une tentative vide, retrouvée comme telle', async ({
    assert,
  }) => {
    const { service, employee } = await completedExercise()
    await service.saveDraft({ employeeId: employee.id, type, data: {}, newAttempt: true })

    const { initialDraft, exerciseProgressPercent } = await service.findSavedState(
      employee.id,
      type
    )
    assert.equal(initialDraft?.origin, EXERCISE_DRAFT_ORIGINS.ATTEMPT)
    assert.deepEqual(initialDraft?.data, {})
    assert.equal(exerciseProgressPercent, 0)
  })

  test('valider remplace le résultat et ferme la tentative ; un brouillon tardif est refusé', async ({
    assert,
  }) => {
    const { service, employee, result } = await completedExercise()
    await service.saveDraft({ employeeId: employee.id, type, data: {}, newAttempt: true })
    await service.saveResult({
      employeeId: employee.id,
      type,
      status: exerciceResultStatusValues.COMPLETED,
      data: { ...answers, openness: 2 },
      plan: [],
    })

    await result.refresh()
    assert.equal(result.data.openness, 2)
    assert.isNull(result.attemptData)
    assert.isNull(result.attemptUpdatedAt)
    await assert.rejects(
      () => service.saveDraft({ employeeId: employee.id, type, data: {} }),
      ExerciseAlreadyCompletedError
    )
  })

  test('ouvrir une tentative ne lance aucune analyse IA', async ({ assert }) => {
    const { service, employee, result } = await completedExercise()
    await service.saveDraft({ employeeId: employee.id, type, data: answers, newAttempt: true })
    await result.refresh()
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.DONE)
    assert.isNull(result.qualitativeAnalysisRequestId)
  })
})

test.group('ExerciseResultsService.resetForEmployee (#72)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const service = new ExerciseResultsService({} as any)

  test('supprime brouillons et résultats du type, garde les autres exercices', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const { employee } = await createCandidate({
      organization: await advisor.related('organization').query().firstOrFail(),
      advisor,
    })
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
    })
      .apply('attempted')
      .createMany(2)
    const disc = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.DISC,
    }).create()

    await service.resetForEmployee(advisor, employee.id, 'VALUES')

    const left = await ExerciseResult.query().where('employeeId', employee.id)
    assert.deepEqual(
      left.map((r) => r.id),
      [disc.id]
    )
  })

  test('rouvre l’étape du plan que l’exercice validait (#219)', async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const step = await SupportPlanStepFactory.merge({
      employeeId: employee.id,
      completed: true,
    }).create()
    await SupportPlanStepExerciseFactory.merge({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.VALUES,
    }).create()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
    }).create()

    await service.resetForEmployee(advisor, employee.id, EXERCICE_RESULTS_TYPES.VALUES)

    await step.refresh()
    assert.isFalse(step.completed)
  })

  test('rien à réinitialiser ou type inconnu → ExerciseResultNotFoundError', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { employee } = await createCandidate({
      organization: await advisor.related('organization').query().firstOrFail(),
      advisor,
    })

    await assert.rejects(
      () => service.resetForEmployee(advisor, employee.id, 'values'),
      ExerciseResultNotFoundError
    )
    await assert.rejects(
      () => service.resetForEmployee(advisor, employee.id, 'xyz'),
      ExerciseResultNotFoundError
    )
  })

  test('candidat hors périmètre → EmployeeNotFoundError, résultats conservés', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const { employee } = await createCandidate({ organization: await createOrganization() })
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
    }).create()

    await assert.rejects(
      () => service.resetForEmployee(advisor, employee.id, 'values'),
      EmployeeNotFoundError
    )
    assert.lengthOf(await ExerciseResult.query().where('employeeId', employee.id), 1)
  })
})

test.group('ExerciseResultsService.retryFailedAnalysis (#171)', (group) => {
  group.each.setup(() => {
    swapFakeAiProvider()
    return () => restoreAiProvider()
  })
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function advisorWithCandidate() {
    const advisor = await createAdvisor()
    const { employee } = await createCandidate({
      organization: await advisor.related('organization').query().firstOrFail(),
      advisor,
    })
    return { advisor, employee }
  }

  test('relance une analyse `failed` : le job tourne et enregistre l’analyse', async ({
    assert,
  }) => {
    const { advisor, employee } = await advisorWithCandidate()
    const result = await ExerciseResultFactory.apply('analysisFailed')
      .merge({ employeeId: employee.id, type: EXERCICE_RESULTS_TYPES.VALUES })
      .create()
    const service = await app.container.make(ExerciseResultsService)

    await service.retryFailedAnalysis(advisor, employee.id, 'VALUES')

    await result.refresh()
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.DONE)
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
  })

  test('analyse non en échec (terminée, en cours ou jamais demandée) → refus', async ({
    assert,
  }) => {
    const { advisor, employee } = await advisorWithCandidate()
    const service = await app.container.make(ExerciseResultsService)
    const statuses = [
      QUALITATIVE_ANALYSIS_STATUSES.DONE,
      QUALITATIVE_ANALYSIS_STATUSES.PENDING,
      null,
    ] as const
    const types = [
      EXERCICE_RESULTS_TYPES.VALUES,
      EXERCICE_RESULTS_TYPES.DISC,
      EXERCICE_RESULTS_TYPES.MOTIVATION,
    ] as const
    await ExerciseResultFactory.merge(
      statuses.map((status, index) => ({
        employeeId: employee.id,
        type: types[index],
        qualitativeAnalysisStatus: status,
      }))
    ).createMany(3)

    for (const [index, type] of types.entries()) {
      await assert.rejects(
        () => service.retryFailedAnalysis(advisor, employee.id, type),
        statuses[index] === QUALITATIVE_ANALYSIS_STATUSES.PENDING
          ? QualitativeAnalysisInProgressError
          : QualitativeAnalysisNotRetryableError
      )
    }
  })

  test('aucun résultat ou type inconnu → ExerciseResultNotFoundError', async ({ assert }) => {
    const { advisor, employee } = await advisorWithCandidate()
    const service = await app.container.make(ExerciseResultsService)

    await assert.rejects(
      () => service.retryFailedAnalysis(advisor, employee.id, 'values'),
      ExerciseResultNotFoundError
    )
    await assert.rejects(
      () => service.retryFailedAnalysis(advisor, employee.id, 'xyz'),
      ExerciseResultNotFoundError
    )
  })

  test('dernière ligne en brouillon (même marquée `failed`) → refus, statut masqué', async ({
    assert,
  }) => {
    const { advisor, employee } = await advisorWithCandidate()
    const draft = await ExerciseResultFactory.apply('analysisFailed')
      .merge({
        employeeId: employee.id,
        type: EXERCICE_RESULTS_TYPES.VALUES,
        status: exerciceResultStatusValues.DRAFT,
      })
      .create()
    const service = await app.container.make(ExerciseResultsService)

    assert.isNull(service.analysisStatusForDisplay(draft))
    await assert.rejects(
      () => service.retryFailedAnalysis(advisor, employee.id, 'values'),
      QualitativeAnalysisNotRetryableError
    )
  })

  test('ré-analyse en échec avec une analyse précédente : relançable (B2B)', async ({ assert }) => {
    const { advisor, employee } = await advisorWithCandidate()
    const result = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      qualitativeAnalysis: 'Analyse précédente',
      qualitativeAnalysisStatus: QUALITATIVE_ANALYSIS_STATUSES.FAILED,
    }).create()
    const service = await app.container.make(ExerciseResultsService)

    await service.retryFailedAnalysis(advisor, employee.id, 'values')

    await result.refresh()
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.DONE)
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
    assert.isNotNull(result.qualitativeAnalysisRequestId)
  })

  test('findLatestResult : dernière ligne du type, `null` pour un type inconnu', async ({
    assert,
  }) => {
    const { employee } = await advisorWithCandidate()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      date: DateTime.fromISO('2024-01-01'),
    }).create()
    const latest = await ExerciseResultFactory.merge({
      employeeId: employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      date: DateTime.fromISO('2024-06-01'),
      status: exerciceResultStatusValues.DRAFT,
    }).create()
    const service = await app.container.make(ExerciseResultsService)

    const found = await service.findLatestResult(employee.id, 'VALUES')
    assert.equal(found?.id, latest.id)
    assert.isNull(await service.findLatestResult(employee.id, 'xyz'))
  })

  test('candidat hors périmètre → EmployeeNotFoundError, statut inchangé', async ({ assert }) => {
    const advisor = await createAdvisor()
    const { employee } = await createCandidate({ organization: await createOrganization() })
    const result = await ExerciseResultFactory.apply('analysisFailed')
      .merge({ employeeId: employee.id, type: EXERCICE_RESULTS_TYPES.VALUES })
      .create()
    const service = await app.container.make(ExerciseResultsService)

    await assert.rejects(
      () => service.retryFailedAnalysis(advisor, employee.id, 'values'),
      EmployeeNotFoundError
    )
    await result.refresh()
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.FAILED)
  })

  test('B2C : exercice verrouillé (forfait non réglé) → refus, statut inchangé', async ({
    assert,
  }) => {
    const expert = await createInHouseExpert()
    const { employee } = await createB2cCandidate({ expert })
    const locked = Object.values(EXERCICE_RESULTS_TYPES).find(
      (type) => !B2C_FREE_EXERCISE_TYPES.includes(type as any)
    )!
    const result = await ExerciseResultFactory.apply('analysisFailed')
      .merge({ employeeId: employee.id, type: locked })
      .create()
    const service = await app.container.make(ExerciseResultsService)

    await assert.rejects(
      () => service.retryFailedAnalysis(expert, employee.id, locked),
      QualitativeAnalysisNotRetryableError
    )
    await result.refresh()
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.FAILED)
  })
})

test.group('ExerciseResultsService — analyse indisponible et relances (#225)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => () => restoreAiProvider())
  const type = EXERCICE_RESULTS_TYPES.VALUES

  async function followed() {
    const advisor = await createAdvisor()
    const { employee } = await createCandidate({
      organization: await advisor.related('organization').query().firstOrFail(),
      advisor,
    })
    const step = await SupportPlanStepFactory.merge({
      employeeId: employee.id,
      advisorId: advisor.id,
      isLocked: false,
    }).create()
    await SupportPlanStepExerciseFactory.merge({
      supportPlanStepId: step.id,
      exerciseType: type,
    }).create()
    const service = await app.container.make(ExerciseResultsService)
    return { advisor, employee, service }
  }

  function completed(employeeId: number, data: Record<string, unknown>) {
    return { employeeId, type, status: exerciceResultStatusValues.COMPLETED, data, plan: [] }
  }

  test('saveResult sans fournisseur : aucune analyse enfilée, statut `unavailable`', async ({
    assert,
  }) => {
    const { employee, service } = await followed()

    const saved = await service.saveResult(completed(employee.id, { step: 2 }))

    assert.isFalse(saved.analysisQueued)
    const result = await ExerciseResult.findByOrFail('employeeId', employee.id)
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE)
    assert.isNull(result.qualitativeAnalysis)
    assert.isNull(result.analyzedAt)
    assert.isNull(result.qualitativeAnalysisRequestId)
  })

  test('sans fournisseur, une analyse toujours valable reste `done` ; périmée, elle devient indisponible', async ({
    assert,
  }) => {
    const { employee, service } = await followed()
    const result = await ExerciseResultFactory.apply('analyzed')
      .merge({ employeeId: employee.id, type, data: { step: 2 }, qualitativeAnalysis: 'Vraie' })
      .create()

    await service.saveResult(completed(employee.id, { step: 2 }))
    await result.refresh()
    assert.equal(result.qualitativeAnalysis, 'Vraie')
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.DONE)

    await service.saveResult(completed(employee.id, { step: 2, answers: [1] }))
    await result.refresh()
    assert.isNull(result.qualitativeAnalysis)
    assert.equal(result.qualitativeAnalysisStatus, QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE)
  })

  test('conseiller : refus sans fournisseur, lancement une fois configuré', async ({ assert }) => {
    const { advisor, employee, service } = await followed()
    const result = await ExerciseResultFactory.apply('analysisUnavailable')
      .merge({ employeeId: employee.id, type })
      .create()

    assert.deepEqual(await service.analysisViewForTeam(employee, result), {
      status: QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE,
      canLaunch: false,
    })
    await assert.rejects(
      () => service.retryFailedAnalysis(advisor, employee.id, type),
      QualitativeAnalysisUnavailableError
    )

    swapFakeAiProvider()
    await service.retryFailedAnalysis(advisor, employee.id, type)
    await result.refresh()
    assert.equal(result.qualitativeAnalysis, FAKE_ANALYSIS)
    assert.isNull(await service.analysisViewForTeam(employee, result))
  })

  test('plafond du candidat : le conseiller peut encore relancer, de nouvelles réponses le remettent à zéro', async ({
    assert,
  }) => {
    const ai = swapFakeAiProvider()
    ai.respond = () => {
      throw new Error('panne')
    }
    const { advisor, employee, service } = await followed()
    const result = await ExerciseResultFactory.apply('analysisFailed')
      .merge({
        employeeId: employee.id,
        type,
        data: { step: 2 },
        qualitativeAnalysisRetryCount: CANDIDATE_ANALYSIS_MAX_RETRIES,
      })
      .create()

    assert.deepEqual(await service.analysisViewForCandidate(employee, type), {
      status: QUALITATIVE_ANALYSIS_STATUSES.FAILED,
      canLaunch: false,
    })
    const teamView = await service.analysisViewForTeam(employee, result)
    assert.isTrue(teamView?.canLaunch)
    await assert.rejects(
      () => service.retryAnalysisForCandidate(employee, type),
      QualitativeAnalysisNotRetryableError
    )
    await service.retryFailedAnalysis(advisor, employee.id, type)
    await result.refresh()
    assert.equal(result.qualitativeAnalysisRetryCount, CANDIDATE_ANALYSIS_MAX_RETRIES)

    await service.saveResult(completed(employee.id, { step: 2, answers: [1] }))
    await result.refresh()
    assert.equal(result.qualitativeAnalysisRetryCount, 0)
    const reopened = await service.analysisViewForCandidate(employee, type)
    assert.isTrue(reopened?.canLaunch)
  })
})
