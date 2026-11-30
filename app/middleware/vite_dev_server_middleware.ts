import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { Vite } from '@adonisjs/vite'

/**
 * Relaie les requêtes au serveur de dev Vite (`/@vite/client`, modules
 * `inertia/…`) — remplace `@adonisjs/vite/vite_middleware`.
 *
 * Le middleware du paquet lit `vite.getDevServer()` une seule fois, dans son
 * constructeur, et c'est un singleton du conteneur. Or le serveur HTTP écoute
 * avant que le provider Vite crée son serveur de dev (`ready()`, après
 * `listen`) : une requête reçue dans cette fenêtre — la sonde `/__e2e/ping`
 * de Playwright, un premier rechargement en `pnpm dev` — instancie le
 * middleware sans serveur, et tout Vite répond 404 jusqu'à l'arrêt (pages
 * jamais hydratées, préchauffage E2E en échec en CI). Ici le serveur est relu
 * à chaque requête : une requête trop précoce passe simplement son chemin.
 *
 * En production (build), il n'y a jamais de serveur de dev : `next()`.
 */
@inject()
export default class ViteDevServerMiddleware {
  constructor(protected vite: Vite) {}

  async handle({ request, response }: HttpContext, next: NextFn) {
    const devServer = this.vite.getDevServer()
    if (!devServer) return next()

    return new Promise<void>((resolve, reject) => {
      const done = (error?: unknown) => {
        response.response.removeListener('finish', done)
        if (error) reject(error)
        else resolve()
      }
      response.response.addListener('finish', done)
      response.relayHeaders()
      devServer.middlewares.handle(request.request, response.response, async () => {
        response.response.removeListener('finish', done)
        try {
          await next()
          done()
        } catch (error) {
          done(error)
        }
      })
    })
  }
}
