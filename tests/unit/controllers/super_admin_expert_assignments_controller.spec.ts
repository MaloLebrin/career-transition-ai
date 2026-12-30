import SuperAdminExpertAssignmentsController, {
  EXPERT_REMOVED_MESSAGE,
  EXPERT_REPLACED_MESSAGE,
} from '#controllers/super_admin_expert_assignments_controller'
import type { ExpertAssignmentService } from '#services/expert_assignment_service'
import { test } from '@japa/runner'

/** Contrôleur fin (#236) : tout passe par le service, remplacé par un faux. */
function setup(validated: Record<string, unknown>) {
  const calls: Array<[string, unknown]> = []
  const flashes: Array<[string, string]> = []
  const state = { back: false }
  const service = {
    replace: async (input: unknown) => calls.push(['replace', input]),
    remove: async (input: unknown) => calls.push(['remove', input]),
  } as unknown as ExpertAssignmentService
  const ctx = {
    params: { employeeId: '7' },
    request: { validateUsing: async () => validated },
    session: { flash: (key: string, value: string) => flashes.push([key, value]) },
    response: {
      redirect: () => ({
        withQs: () => ({
          back: () => {
            state.back = true
          },
        }),
      }),
    },
  } as any
  return {
    controller: new SuperAdminExpertAssignmentsController(service),
    ctx,
    calls,
    flashes,
    state,
  }
}

test.group('SuperAdminExpertAssignmentsController (#236)', () => {
  test('update : remplacement, message, retour à la liste', async ({ assert }) => {
    const payload = { currentExpertUserId: 3, expertUserId: 4 }
    const { controller, ctx, calls, flashes, state } = setup(payload)
    await controller.update(ctx)
    assert.deepEqual(calls, [['replace', { employeeId: 7, ...payload }]])
    assert.deepEqual(flashes, [['success', EXPERT_REPLACED_MESSAGE]])
    assert.isTrue(state.back)
  })

  test('destroy : retrait, message, retour à la liste', async ({ assert }) => {
    const { controller, ctx, calls, flashes, state } = setup({ currentExpertUserId: 3 })
    await controller.destroy(ctx)
    assert.deepEqual(calls, [['remove', { employeeId: 7, currentExpertUserId: 3 }]])
    assert.deepEqual(flashes, [['success', EXPERT_REMOVED_MESSAGE]])
    assert.isTrue(state.back)
  })
})
