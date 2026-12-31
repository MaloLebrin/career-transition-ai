import ExerciseResultsController from '#controllers/exercise_results_controller'
import type { ExerciseAccessService } from '#services/exercise_access_service'
import { ExerciseResultsService } from '#services/exercise_results_service'
import { EXERCISE_LOCK_REASONS } from '#shared/constants/b2c'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import { EXERCICE_RESULTS_TYPES, EXERCISE_LIST } from '#shared/constants/exercises'
import { createAdvisor, createEmployeeFor } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

const fakeEmployeesService = {
  getEmployeeForUser: async () => ({ id: 1, exerciseResults: [] }),
} as any

/** Accès B2B (#100) : les exercices déverrouillés par le plan passés en paramètre. */
function fakeAccess(unlocked: string[] = []): ExerciseAccessService {
  const access: ExerciseAccess = {
    accountType: 'b2b',
    unlockedExerciseSlugs: unlocked as ExerciseAccess['unlockedExerciseSlugs'],
    lockedReason: EXERCISE_LOCK_REASONS.PLAN,
    hasPaidAccess: true,
    freeExerciseTypes: [],
    paymentsEnabled: false,
  }
  return { resolve: async () => access } as unknown as ExerciseAccessService
}

function makeCtx(overrides: any = {}) {
  const flashes: Record<string, any> = {}
  let inertiaRenderPage: string | null = null
  let inertiaRenderProps: any = null

  return {
    auth: overrides.auth ?? { user: { id: 1, organizationId: 10 } },
    params: overrides.params ?? { id: 1, type: EXERCICE_RESULTS_TYPES.MOTIVATION },
    request: overrides.request ?? {
      validateUsing: async () => ({
        type: EXERCICE_RESULTS_TYPES.MOTIVATION,
        status: 'completed',
        date: '2025-01-01',
        duration: 120,
        data: { foo: 'bar' },
        plan: [],
      }),
    },
    response: {
      unauthorizedCalled: false,
      redirectUrl: '',
      redirectBackCalled: false,
      unauthorized() {
        this.unauthorizedCalled = true
        return this
      },
      redirect(url?: string) {
        if (url !== undefined) {
          this.redirectUrl = url
          return this
        }
        return {
          back: () => {
            this.redirectBackCalled = true
          },
        }
      },
      jsonBody: undefined as any,
      json(body: any) {
        this.jsonBody = body
        return this
      },
      noContentCalled: false,
      noContent() {
        this.noContentCalled = true
        return this
      },
    },
    session: {
      flash(key: string, value: any) {
        flashes[key] = value
      },
    },
    inertia: {
      render(page: string, props: any) {
        inertiaRenderPage = page
        inertiaRenderProps = props
        return props
      },
    },
    flashes,
    _inertiaRenderPage: () => inertiaRenderPage,
    _inertiaRenderProps: () => inertiaRenderProps,
  } as any
}

/**
 * Le contrôleur résout le candidat dans l'organisation du conseiller connecté
 * (404 sinon) : il faut une vraie fiche en base, rattachée à cette organisation.
 */
async function ownEmployeeCtx(overrides: any = {}) {
  const advisor = await createAdvisor()
  const employee = await createEmployeeFor(advisor)
  const ctx = makeCtx({
    auth: { user: { id: advisor.id, organizationId: advisor.organizationId } },
    params: { id: String(employee.id), type: EXERCICE_RESULTS_TYPES.MOTIVATION },
    ...overrides,
  })
  return { ctx, employee }
}

/** Seul l'enregistrement est simulé : le périmètre du conseiller reste le vrai. */
function serviceSaving(saveResult: (input: any) => Promise<{ analysisQueued: boolean }>) {
  const { findTeamEmployeeOrFail } = ExerciseResultsService.prototype
  return { findTeamEmployeeOrFail, saveResult } as unknown as ExerciseResultsService
}

test.group('ExerciseResultsController.storeFromDashboard', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('returns unauthorized when no auth user', async ({ assert }) => {
    const service = serviceSaving(async () => ({ analysisQueued: true }))
    const controller = new ExerciseResultsController(service, fakeEmployeesService, fakeAccess())
    const ctx = makeCtx({ auth: { user: null } })

    await controller.storeFromDashboard(ctx)

    assert.isTrue(ctx.response.unauthorizedCalled)
  })

  test('calls service and flashes dynamic success message', async ({ assert }) => {
    const service = serviceSaving(async () => ({ analysisQueued: true }))
    const controller = new ExerciseResultsController(service, fakeEmployeesService, fakeAccess())
    const { ctx, employee } = await ownEmployeeCtx()

    await controller.storeFromDashboard(ctx)

    assert.equal(ctx.response.redirectUrl, `/dashboard/conseiller/employees/${employee.id}`)
    assert.equal(
      ctx.flashes.success,
      "Exercice « Analyse Motivations » enregistré. L'analyse IA se prépare en arrière-plan."
    )
  })

  test("refuse (404) un candidat d'une autre organisation sans appeler le service", async ({
    assert,
  }) => {
    const calls: unknown[] = []
    const service = serviceSaving(async (input: unknown) => {
      calls.push(input)
      return { analysisQueued: false }
    })
    const controller = new ExerciseResultsController(service, fakeEmployeesService, fakeAccess())
    const { ctx } = await ownEmployeeCtx()
    const intruder = await createAdvisor()
    ctx.auth.user = { id: intruder.id, organizationId: intruder.organizationId }

    await assert.rejects(() => controller.storeFromDashboard(ctx), /Row not found/)
    assert.lengthOf(calls, 0)
  })

  test('n’annonce pas d’analyse IA quand aucune n’est lancée (#221)', async ({ assert }) => {
    const service = serviceSaving(async () => ({ analysisQueued: false }))
    const controller = new ExerciseResultsController(service, fakeEmployeesService, fakeAccess())
    const { ctx } = await ownEmployeeCtx()

    await controller.storeFromDashboard(ctx)

    assert.equal(ctx.flashes.success, 'Exercice « Analyse Motivations » enregistré.')
  })

  test('uses correct label for different exercise types', async ({ assert }) => {
    const calls: any[] = []
    const service = serviceSaving(async (input: any) => {
      calls.push(input)
      return { analysisQueued: true }
    })
    const controller = new ExerciseResultsController(service, fakeEmployeesService, fakeAccess())

    const { ctx: motivationCtx } = await ownEmployeeCtx()
    await controller.storeFromDashboard(motivationCtx)
    assert.equal(
      motivationCtx.flashes.success,
      "Exercice « Analyse Motivations » enregistré. L'analyse IA se prépare en arrière-plan."
    )

    const { ctx: valuesCtx } = await ownEmployeeCtx({
      request: {
        validateUsing: async () => ({
          type: EXERCICE_RESULTS_TYPES.VALUES,
          status: 'completed',
          date: '2025-01-01',
          duration: 120,
          data: {},
          qualitativeAnalysis: null,
          plan: [],
        }),
      },
    })
    await controller.storeFromDashboard(valuesCtx)
    assert.equal(
      valuesCtx.flashes.success,
      "Exercice « Recherche de Valeurs » enregistré. L'analyse IA se prépare en arrière-plan."
    )
  })
})

test.group('ExerciseResultsController.exerciseListCandidat', () => {
  test('returns unauthorized when no auth user', async ({ assert }) => {
    const service = {} as unknown as ExerciseResultsService
    const controller = new ExerciseResultsController(service, fakeEmployeesService, fakeAccess())
    const ctx = makeCtx({ auth: { user: null } })

    await controller.exerciseListCandidat(ctx)

    assert.isTrue(ctx.response.unauthorizedCalled)
  })

  test('renders dashboard/exercises/List with exercises and context candidat', async ({
    assert,
  }) => {
    const service = {} as unknown as ExerciseResultsService
    const controller = new ExerciseResultsController(
      service,
      fakeEmployeesService,
      fakeAccess([EXERCICE_RESULTS_TYPES.MOTIVATION])
    )
    const ctx = makeCtx()

    await controller.exerciseListCandidat(ctx)

    assert.equal(ctx._inertiaRenderPage(), 'dashboard/employee/exercises/List')
    assert.deepEqual(ctx._inertiaRenderProps().exercises, EXERCISE_LIST)
    assert.deepEqual(ctx._inertiaRenderProps().unlockedExerciseSlugs, [
      EXERCICE_RESULTS_TYPES.MOTIVATION,
    ])
    assert.deepEqual(ctx._inertiaRenderProps().completedExerciseSlugs, [])
    assert.equal(ctx._inertiaRenderProps().lockedReason, EXERCISE_LOCK_REASONS.PLAN)
    assert.equal(ctx._inertiaRenderProps().accountType, 'b2b')
  })

  test('returns completedExerciseSlugs from latest status by type', async ({ assert }) => {
    const service = {} as unknown as ExerciseResultsService
    const employeeService = {
      getEmployeeForUser: async () => ({
        id: 1,
        exerciseResults: [
          // Old completed entry (should be ignored because newer draft exists).
          {
            type: EXERCICE_RESULTS_TYPES.MOTIVATION,
            status: 'completed',
            date: { toISO: () => '2026-01-01T10:00:00.000Z' },
            updatedAt: { toISO: () => '2026-01-01T10:00:00.000Z' },
          },
          {
            type: EXERCICE_RESULTS_TYPES.MOTIVATION,
            status: 'draft',
            date: null,
            updatedAt: { toISO: () => '2026-02-01T10:00:00.000Z' },
          },
          {
            type: EXERCICE_RESULTS_TYPES.VALUES,
            status: 'completed',
            date: { toISO: () => '2026-03-01T10:00:00.000Z' },
            updatedAt: { toISO: () => '2026-03-01T10:00:00.000Z' },
          },
        ],
      }),
    } as any

    const controller = new ExerciseResultsController(
      service,
      employeeService,
      fakeAccess([EXERCICE_RESULTS_TYPES.MOTIVATION, EXERCICE_RESULTS_TYPES.VALUES])
    )
    const ctx = makeCtx()

    await controller.exerciseListCandidat(ctx)

    assert.deepEqual(ctx._inertiaRenderProps().completedExerciseSlugs, [
      EXERCICE_RESULTS_TYPES.VALUES,
    ])
  })
})

test.group('ExerciseResultsController.exerciseListConseiller', () => {
  test('returns unauthorized when no auth user', async ({ assert }) => {
    const service = {} as unknown as ExerciseResultsService
    const controller = new ExerciseResultsController(service, fakeEmployeesService, fakeAccess())
    const ctx = makeCtx({ auth: { user: null }, params: { id: 42 } })

    await controller.exerciseListConseiller(ctx)

    assert.isTrue(ctx.response.unauthorizedCalled)
  })
})
