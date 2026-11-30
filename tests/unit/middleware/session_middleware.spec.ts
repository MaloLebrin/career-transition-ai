import SessionMiddleware, {
  isTransmitRequest,
  TRANSMIT_PATH_PREFIX,
} from '#middleware/session_middleware'
import sessionConfig from '#config/session'
import { configProvider } from '@adonisjs/core'
import BaseSessionMiddleware from '@adonisjs/session/session_middleware'
import type { ResolvedSessionConfig } from '@adonisjs/session/types'
import type { HttpContext } from '@adonisjs/core/http'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'

async function contextFor(url: string, cookieHeader?: string): Promise<HttpContext> {
  const req = new IncomingMessage(new Socket())
  if (cookieHeader) req.headers.cookie = cookieHeader
  const ctx = await testUtils.createHttpContext({ req })
  ctx.request.url = () => url
  return ctx
}

async function middleware() {
  return new SessionMiddleware(await app.container.make(BaseSessionMiddleware))
}

/**
 * Store `cookie`, celui de la production et des E2E (`.env.test` utilise
 * `memory`, dont `read` rend l'objet stocké lui-même : y lire un flash le
 * retire sans commit, ce qui ne dit rien du comportement réel).
 */
async function cookieStoreMiddleware() {
  const config = await configProvider.resolve<ResolvedSessionConfig>(app, sessionConfig)
  if (!config) throw new Error('Configuration de session introuvable')
  const base = new BaseSessionMiddleware(
    { ...config, store: 'cookie' },
    await app.container.make('emitter')
  )
  return new SessionMiddleware(base)
}

function setCookies(ctx: HttpContext): string[] {
  const header = ctx.response.getHeader('set-cookie')
  return Array.isArray(header) ? header : header ? [String(header)] : []
}

function writesSessionCookie(ctx: HttpContext): boolean {
  return setCookies(ctx).some((cookie) => cookie.startsWith('adonis-session='))
}

/** En-tête `Cookie` que renverrait le navigateur après cette réponse. */
function cookieHeaderAfter(ctx: HttpContext): string {
  return setCookies(ctx)
    .map((cookie) => cookie.split(';')[0])
    .join('; ')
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

  test('un flash en attente survit à une requête Transmit et reste pour la page suivante', async ({
    assert,
  }) => {
    const sessionMiddleware = await cookieStoreMiddleware()

    // L'action pose le flash ; le navigateur renvoie son cookie.
    const action = await contextFor('/dashboard/conseiller/employees/1/synthesis')
    await sessionMiddleware.handle(action, async () => {
      action.session.flash('success', 'Export PDF supprimé.')
    })
    const cookie = cookieHeaderAfter(action)

    // Abonnement Transmit parti avec ce cookie : il ne doit ni réécrire la
    // session ni consommer le flash (`initiate` le retire de la session lue).
    const transmit = await contextFor(`${TRANSMIT_PATH_PREFIX}subscribe`, cookie)
    await sessionMiddleware.handle(transmit, async () => {})
    assert.isFalse(writesSessionCookie(transmit))

    // La page suivante, avec le même cookie, reçoit encore le flash.
    const nextPage = await contextFor('/dashboard/conseiller/employees/1/synthesis', cookie)
    await sessionMiddleware.handle(nextPage, async () => {
      assert.equal(nextPage.session.flashMessages.get('success'), 'Export PDF supprimé.')
    })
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
