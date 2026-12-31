import { test } from '@japa/runner'
import SupportPlanStepsController from '#controllers/support_plan_steps_controller'
import { appointmentStatusValidator } from '#validators/support_plan_step/appointment_status_validator'
import { createStepValidator } from '#validators/support_plan_step/create_step_validator'
import { updateStepValidator } from '#validators/support_plan_step/update_step_validator'

/**
 * Unit — `SupportPlanStepsController` (#181) : contrôleur fin. Il valide, délègue
 * à `SupportPlanStepsService` (périmètre, transactions, notifications — testés
 * dans `support_plan_steps_service.spec.ts`), puis flash + redirect back. Le
 * contrôle de rôle est porté par la route.
 */

const user = { id: 7, role: 'advisor', organizationId: 3 }

function makeContext(params: Record<string, unknown>, payload: unknown = {}) {
  const validators: unknown[] = []
  const flashes: Array<[string, string]> = []
  const state = { redirectedBack: false }
  const ctx = {
    auth: { getUserOrFail: () => user },
    params,
    request: {
      validateUsing(validator: unknown) {
        validators.push(validator)
        return Promise.resolve(payload)
      },
    },
    response: {
      redirect: () => ({
        back() {
          state.redirectedBack = true
        },
      }),
    },
    session: {
      flash(key: string, value: string) {
        flashes.push([key, value])
      },
    },
  } as any
  return { ctx, validators, flashes, state }
}

function makeService() {
  const calls: Array<[string, ...unknown[]]> = []
  const service = {
    async create(...args: unknown[]) {
      calls.push(['create', ...args])
    },
    async update(...args: unknown[]) {
      calls.push(['update', ...args])
    },
    async destroy(...args: unknown[]) {
      calls.push(['destroy', ...args])
    },
    async setAppointmentStatus(...args: unknown[]) {
      calls.push(['setAppointmentStatus', ...args])
    },
    async setLocked(...args: unknown[]) {
      calls.push(['setLocked', ...args])
    },
  }
  return { calls, controller: new SupportPlanStepsController(service as any) }
}

test.group('SupportPlanStepsController', () => {
  test('store : valide puis crée le RDV du candidat de la route', async ({ assert }) => {
    const { calls, controller } = makeService()
    const payload = { title: 'Bilan' }
    const { ctx, validators, flashes, state } = makeContext({ id: '12' }, payload)

    await controller.store(ctx)

    assert.deepEqual(validators, [createStepValidator])
    assert.deepEqual(calls, [['create', user, 12, payload]])
    assert.deepEqual(flashes, [['success', 'RDV créé']])
    assert.isTrue(state.redirectedBack)
  })

  test('update : valide puis met à jour le RDV', async ({ assert }) => {
    const { calls, controller } = makeService()
    const payload = { title: 'Après' }
    const { ctx, validators, flashes, state } = makeContext({ id: '12', stepId: '5' }, payload)

    await controller.update(ctx)

    assert.deepEqual(validators, [updateStepValidator])
    assert.deepEqual(calls, [['update', user, 12, 5, payload]])
    assert.deepEqual(flashes, [['success', 'RDV mis à jour']])
    assert.isTrue(state.redirectedBack)
  })

  test('updateAppointmentStatus : valide, délègue et nomme le statut (#237)', async ({
    assert,
  }) => {
    const { calls, controller } = makeService()
    const params = { id: '12', stepId: '5' }
    const { ctx, validators, flashes, state } = makeContext(params, { status: 'no_show' })

    await controller.updateAppointmentStatus(ctx)

    assert.deepEqual(validators, [appointmentStatusValidator])
    assert.deepEqual(calls, [['setAppointmentStatus', user, 12, 5, 'no_show']])
    assert.deepEqual(flashes, [['success', 'Statut enregistré : Absence au RDV']])
    assert.isTrue(state.redirectedBack)
  })

  test('destroy, unlock, lock : délèguent au service', async ({ assert }) => {
    const { calls, controller } = makeService()
    const params = { id: '12', stepId: '5' }

    const destroy = makeContext(params)
    await controller.destroy(destroy.ctx)
    const unlock = makeContext(params)
    await controller.unlock(unlock.ctx)
    const lock = makeContext(params)
    await controller.lock(lock.ctx)

    assert.deepEqual(calls, [
      ['destroy', user, 12, 5],
      ['setLocked', user, 12, 5, false],
      ['setLocked', user, 12, 5, true],
    ])
    assert.deepEqual(
      [destroy, unlock, lock].map(({ flashes }) => flashes),
      [
        [['success', 'RDV supprimé']],
        [['success', 'RDV déverrouillé']],
        [['success', 'RDV verrouillé']],
      ]
    )
  })

  test('une erreur du service remonte sans flash ni redirection', async ({ assert }) => {
    const error = new Error('Candidat introuvable.')
    const controller = new SupportPlanStepsController({
      async destroy() {
        throw error
      },
    } as any)
    const { ctx, flashes, state } = makeContext({ id: '12', stepId: '5' })

    await assert.rejects(() => controller.destroy(ctx), 'Candidat introuvable.')
    assert.deepEqual(flashes, [])
    assert.isFalse(state.redirectedBack)
  })
})
