import ClientErrorsController from '#controllers/client_errors_controller'
import type { ClientErrorsService } from '#services/client_errors_service'
import { test } from '@japa/runner'

function makeCtx(user: { id: number } | null, headers: Record<string, string> = {}) {
  const response = {
    status: 200,
    noContent() {
      this.status = 204
      return this
    },
  }
  return {
    response,
    ctx: {
      request: {
        validateUsing: async () => ({ name: 'Error', message: 'boom', url: '/dashboard' }),
        header: (name: string) => headers[name],
      },
      response,
      auth: { user },
    } as any,
  }
}

/** `POST /client-errors` (#178) : contrôleur fin, id utilisateur lu dans la session. */
test.group('ClientErrorsController.store', () => {
  test("passe le payload validé, l'id de session et Sec-Fetch-Site, puis 204", async ({
    assert,
  }) => {
    const calls: unknown[][] = []
    const service = { report: (...args: unknown[]) => calls.push(args) && true }
    const controller = new ClientErrorsController(service as unknown as ClientErrorsService)
    const { ctx, response } = makeCtx({ id: 9 }, { 'sec-fetch-site': 'same-origin' })

    await controller.store(ctx)

    assert.equal(response.status, 204)
    assert.deepEqual(calls, [
      [
        { name: 'Error', message: 'boom', url: '/dashboard' },
        { userId: 9, fetchSite: 'same-origin' },
      ],
    ])
  })

  test('invité : userId null', async ({ assert }) => {
    const calls: unknown[][] = []
    const service = { report: (...args: unknown[]) => calls.push(args) && true }
    const controller = new ClientErrorsController(service as unknown as ClientErrorsService)
    const { ctx } = makeCtx(null)

    await controller.store(ctx)

    assert.deepEqual(calls[0][1], { userId: null, fetchSite: undefined })
  })
})
