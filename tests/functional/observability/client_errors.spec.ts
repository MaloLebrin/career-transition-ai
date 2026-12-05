import {
  setErrorReporter,
  type ErrorContext,
  type ErrorReporter,
} from '#services/error_tracking_service'
import { CLIENT_ERROR_LIMITS, CLIENT_ERRORS_PATH } from '#shared/constants/error_tracking'
import { CLIENT_ERRORS_GLOBAL_LIMIT, CLIENT_ERRORS_LIMIT } from '#start/limiter'
import { createAdvisor } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'

/**
 * `POST /client-errors` (#178) : erreurs de rendu React remontées par
 * `navigator.sendBeacon`, connecté ou non. Rapporteur factice : rien ne part.
 */

const TOKEN = 'ab'.repeat(32)

function body(overrides: Record<string, unknown> = {}) {
  return {
    name: 'TypeError',
    message: 'boom',
    stack: 'TypeError: boom\n    at Page (https://app.example.com/assets/app.js:1:2)',
    componentStack: '\n    at Page',
    url: `https://app.example.com/onboarding/${TOKEN}?email=jeanne@example.com`,
    ...overrides,
  }
}

/**
 * Beacon tel qu'un navigateur l'envoie : `Sec-Fetch-Site: same-origin`, sans
 * `Accept: application/json` (`sendBeacon` envoie `*\/*`).
 */
function beacon(client: ApiClient, ip: string) {
  return client
    .post(CLIENT_ERRORS_PATH)
    .header('X-Forwarded-For', ip)
    .header('Sec-Fetch-Site', 'same-origin')
}

function capture() {
  const captured: { error: unknown; context: ErrorContext }[] = []
  const reporter: ErrorReporter = { capture: (error, context) => captured.push({ error, context }) }
  setErrorReporter(reporter)
  return captured
}

test.group('POST /client-errors (functional)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.teardown(() => {
    setErrorReporter(null)
  })

  test('invité : 204 et erreur remontée sans jeton ni e-mail', async ({ assert, client }) => {
    const captured = capture()

    const response = await beacon(client, '203.0.113.40').json(body())

    response.assertStatus(204)
    assert.lengthOf(captured, 1)
    assert.isNull(captured[0].context.userId)
    assert.equal(captured[0].context.tags?.url, 'https://app.example.com/onboarding/:token')
    assert.notInclude(JSON.stringify(captured[0].context), TOKEN)
    assert.notInclude(JSON.stringify(captured[0].context), 'jeanne@example.com')
  })

  test("connecté : l'id vient de la session, pas du corps", async ({ assert, client }) => {
    const captured = capture()
    const advisor = await createAdvisor()

    const response = await beacon(client, '203.0.113.45')
      .loginAs(advisor)
      .json(body({ userId: 999_999, email: 'autre@example.com' }))

    response.assertStatus(204)
    assert.equal(captured[0].context.userId, advisor.id)
    assert.notInclude(JSON.stringify(captured[0]), 'autre@example.com')
  })

  // Revue #199 : message vide → null (bodyparser) → 422, l'erreur était perdue.
  test('erreur sans message (`new Error()`) : 204 et remontée', async ({ assert, client }) => {
    const captured = capture()

    const response = await beacon(client, '203.0.113.44').json(body({ name: 'Error', message: '' }))

    response.assertStatus(204)
    assert.lengthOf(captured, 1)
    assert.equal((captured[0].error as Error).message, 'Error')
  })

  test("requête d'un autre site ou sans Sec-Fetch-Site : 204 mais rien n'est remonté", async ({
    assert,
    client,
  }) => {
    const captured = capture()

    const crossSite = await client
      .post(CLIENT_ERRORS_PATH)
      .header('X-Forwarded-For', '203.0.113.41')
      .header('Sec-Fetch-Site', 'cross-site')
      .json(body())
    const withoutHeader = await client
      .post(CLIENT_ERRORS_PATH)
      .header('X-Forwarded-For', '203.0.113.41')
      .json(body())

    crossSite.assertStatus(204)
    withoutHeader.assertStatus(204)
    assert.lengthOf(captured, 0)
  })

  // 3ᵉ revue #199 : `sendBeacon` envoie `Accept: */*` ; l'erreur de validation
  // était rendue en HTML (redirection + erreurs flashées en session).
  test('corps invalide ou trop long : 422 JSON, rien en session ni remonté', async ({
    assert,
    client,
  }) => {
    const captured = capture()

    const blankName = await beacon(client, '203.0.113.42').json(body({ name: ' ' }))
    const tooLong = await beacon(client, '203.0.113.42').json(
      body({ message: 'x'.repeat(CLIENT_ERROR_LIMITS.message + 1) })
    )

    for (const response of [blankName, tooLong]) {
      response.assertStatus(422)
      assert.include(response.header('content-type') ?? '', 'application/json')
      assert.deepEqual(response.flashMessages(), {})
    }
    assert.lengthOf(captured, 0)
  })

  // 3ᵉ revue #199 : les requêtes écartées consommaient le plafond global.
  test('les requêtes écartées ne consomment pas les quotas', async ({ assert, client }) => {
    const captured = capture()

    for (let i = 0; i < CLIENT_ERRORS_GLOBAL_LIMIT + 10; i++) {
      const ignored = await client
        .post(CLIENT_ERRORS_PATH)
        .header('X-Forwarded-For', `192.0.2.${i + 1}`)
        .json(body())
      ignored.assertStatus(204)
    }
    const real = await beacon(client, '203.0.113.46').json(body())

    real.assertStatus(204)
    assert.lengthOf(captured, 1)
  })

  test(`au-delà de ${CLIENT_ERRORS_LIMIT} rapports par minute : 429`, async ({
    assert,
    client,
  }) => {
    capture()

    for (let i = 0; i < CLIENT_ERRORS_LIMIT; i++) {
      const attempt = await beacon(client, '203.0.113.43').json(body())
      attempt.assertStatus(204)
    }
    const blocked = await beacon(client, '203.0.113.43').json(body())

    blocked.assertStatus(429)
    assert.exists(blocked.header('retry-after'))
  })

  // 2ᵉ revue #199 : sans plafond global, une rotation d'IP vidait le quota Sentry.
  test(`au-delà de ${CLIENT_ERRORS_GLOBAL_LIMIT} rapports par minute, toutes IP confondues : 429`, async ({
    assert,
    client,
  }) => {
    const captured = capture()

    for (let i = 0; i < CLIENT_ERRORS_GLOBAL_LIMIT; i++) {
      const attempt = await beacon(client, `198.51.100.${i + 1}`).json(body())
      attempt.assertStatus(204)
    }
    const blocked = await beacon(client, '198.51.100.250').json(body())

    blocked.assertStatus(429)
    assert.lengthOf(captured, CLIENT_ERRORS_GLOBAL_LIMIT)
  })
})
