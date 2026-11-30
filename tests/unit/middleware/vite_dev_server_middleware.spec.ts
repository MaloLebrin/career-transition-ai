import ViteDevServerMiddleware from '#middleware/vite_dev_server_middleware'
import app from '@adonisjs/core/services/app'
import type { HttpContext } from '@adonisjs/core/http'
import type { Vite } from '@adonisjs/vite'
import { test } from '@japa/runner'
import { EventEmitter } from 'node:events'
import { readFile } from 'node:fs/promises'

type DevHandler = (req: unknown, res: EventEmitter, fallthrough: () => Promise<void>) => void

/** Vite dont le serveur de dev peut apparaître après la création du middleware. */
function fakeVite() {
  let devServer: { middlewares: { handle: DevHandler } } | undefined
  return {
    vite: { getDevServer: () => devServer } as unknown as Vite,
    startDevServer: (handle: DevHandler) => {
      devServer = { middlewares: { handle } }
    },
  }
}

function makeCtx() {
  const nodeResponse = new EventEmitter()
  const ctx = {
    request: { request: {} },
    response: { response: nodeResponse, relayHeaders: () => {} },
  } as unknown as HttpContext
  return { ctx, nodeResponse }
}

test.group('ViteDevServerMiddleware', () => {
  test('sans serveur de dev (build, démarrage) : passe au middleware suivant', async ({
    assert,
  }) => {
    const { vite } = fakeVite()
    let called = false
    await new ViteDevServerMiddleware(vite).handle(makeCtx().ctx, async () => {
      called = true
    })
    assert.isTrue(called)
  })

  test('serveur de dev créé après le middleware : il est utilisé (course du démarrage)', async ({
    assert,
  }) => {
    const { vite, startDevServer } = fakeVite()
    const middleware = new ViteDevServerMiddleware(vite)

    // Requête reçue avant `ready()` du provider : pas encore de serveur Vite.
    await middleware.handle(makeCtx().ctx, async () => {})

    const served: string[] = []
    startDevServer((_req, res) => {
      served.push('vite')
      res.emit('finish')
    })
    let nextCalled = false
    const { ctx } = makeCtx()
    await middleware.handle(ctx, async () => {
      nextCalled = true
    })

    assert.deepEqual(served, ['vite'])
    assert.isFalse(nextCalled)
  })

  test('module inconnu de Vite : rend la main à Adonis', async ({ assert }) => {
    const { vite, startDevServer } = fakeVite()
    startDevServer((_req, _res, fallthrough) => {
      void fallthrough()
    })
    let nextCalled = false
    await new ViteDevServerMiddleware(vite).handle(makeCtx().ctx, async () => {
      nextCalled = true
    })
    assert.isTrue(nextCalled)
  })

  test('erreur du middleware suivant : propagée', async ({ assert }) => {
    const { vite, startDevServer } = fakeVite()
    startDevServer((_req, _res, fallthrough) => {
      void fallthrough()
    })
    await assert.rejects(
      () =>
        new ViteDevServerMiddleware(vite).handle(makeCtx().ctx, async () => {
          throw new Error('route en erreur')
        }),
      'route en erreur'
    )
  })
})

test.group('ViteDevServerMiddleware | branchement', () => {
  test('le kernel utilise ce middleware, jamais celui de @adonisjs/vite', async ({ assert }) => {
    // `node ace configure @adonisjs/vite` réécrirait l'import d'origine (#179).
    const kernel = await readFile(app.makePath('start/kernel.ts'), 'utf8')
    assert.include(kernel, "import('#middleware/vite_dev_server_middleware')")
    assert.notInclude(kernel, '@adonisjs/vite/vite_middleware')
  })
})
