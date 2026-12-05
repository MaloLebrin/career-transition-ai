import ClientErrorBeaconMiddleware from '#middleware/client_error_beacon_middleware'
import { makeNext } from '#tests/support/http_context'
import { test } from '@japa/runner'

function makeCtx(headers: Record<string, string>) {
  const raw = { headers: { accept: '*/*', ...headers } as Record<string, string> }
  const response = {
    status: 200,
    noContent() {
      this.status = 204
    },
  }
  const ctx = {
    request: {
      request: raw,
      header: (name: string) => raw.headers[name.toLowerCase()],
    },
    response,
  } as any
  return { ctx, raw, response }
}

/** Balise `POST /client-errors` (#178) : filtre avant les limiteurs, réponse JSON forcée. */
test.group('ClientErrorBeaconMiddleware', () => {
  test('même origine : laisse passer et force Accept: application/json', async ({ assert }) => {
    const { ctx, raw, response } = makeCtx({ 'sec-fetch-site': 'same-origin' })
    const { next, calls } = makeNext()

    await new ClientErrorBeaconMiddleware().handle(ctx, next)

    assert.equal(calls.count, 1)
    assert.equal(raw.headers.accept, 'application/json')
    assert.equal(response.status, 200)
  })

  for (const [label, headers] of [
    ['autre site', { 'sec-fetch-site': 'cross-site' }],
    ['même site, autre origine', { 'sec-fetch-site': 'same-site' }],
    ['sans Sec-Fetch-Site (curl)', {}],
  ] as const) {
    test(`${label} : 204 immédiat, ni limiteurs ni contrôleur`, async ({ assert }) => {
      const { ctx, response } = makeCtx(headers)
      const { next, calls } = makeNext()

      await new ClientErrorBeaconMiddleware().handle(ctx, next)

      assert.equal(calls.count, 0)
      assert.equal(response.status, 204)
    })
  }
})
