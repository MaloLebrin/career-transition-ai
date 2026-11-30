import SessionMiddleware, {
  isTransmitRequest,
  TRANSMIT_PATH_PREFIX,
} from '#middleware/session_middleware'
import BaseSessionMiddleware from '@adonisjs/session/session_middleware'
import type { HttpContext } from '@adonisjs/core/http'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

async function contextFor(url: string): Promise<HttpContext> {
  const ctx = await testUtils.createHttpContext()
  ctx.request.url = () => url
  return ctx
}

async function middleware() {
  return new SessionMiddleware(await app.container.make(BaseSessionMiddleware))
}

function writesSessionCookie(ctx: HttpContext): boolean {
  const header = ctx.response.getHeader('set-cookie')
  const cookies = Array.isArray(header) ? header : header ? [String(header)] : []
  return cookies.some((cookie) => cookie.startsWith('adonis-session='))
}

/**
 * Non-régression (E2E `conseiller/synthesis`) : avec le store `cookie`, une
 * requête Transmit parallèle à une action réécrivait l'ancienne session par-dessus
 * celle de l'action, et son flash disparaissait.
 */
test.group('SessionMiddleware', () => {
  test('reconnaît les routes Transmit seulement', async ({ assert }) => {
    assert.isTrue(isTransmitRequest(await contextFor(`${TRANSMIT_PATH_PREFIX}subscribe`)))
    assert.isTrue(isTransmitRequest(await contextFor(`${TRANSMIT_PATH_PREFIX}events`)))
    assert.isFalse(isTransmitRequest(await contextFor('/dashboard/conseiller')))
  })

  test('une requête Transmit qui ne touche pas la session ne la réécrit pas', async ({
    assert,
  }) => {
    const ctx = await contextFor(`${TRANSMIT_PATH_PREFIX}subscribe`)
    let called = false

    const sessionMiddleware = await middleware()
    await sessionMiddleware.handle(ctx, async () => {
      called = true
    })

    assert.isTrue(called)
    assert.isFalse(writesSessionCookie(ctx))
  })

  test('une requête Transmit qui change la session la réécrit', async ({ assert }) => {
    const ctx = await contextFor(`${TRANSMIT_PATH_PREFIX}subscribe`)

    const sessionMiddleware = await middleware()
    await sessionMiddleware.handle(ctx, async () => {
      ctx.session.flash('error', 'Compte désactivé')
    })

    assert.isTrue(writesSessionCookie(ctx))
  })

  test('les autres requêtes gardent le comportement de @adonisjs/session', async ({ assert }) => {
    const ctx = await contextFor('/dashboard/conseiller')

    const sessionMiddleware = await middleware()
    await sessionMiddleware.handle(ctx, async () => {})

    assert.isTrue(writesSessionCookie(ctx))
  })
})
