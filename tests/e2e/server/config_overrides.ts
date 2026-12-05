import { AsyncLocalStorage } from 'node:async_hooks'
import type { IncomingMessage, ServerResponse } from 'node:http'
import app from '@adonisjs/core/services/app'
import { CONFIG_OVERRIDE_HEADER } from '../support/protocol.js'

const store = new AsyncLocalStorage<Record<string, unknown>>()

function parse(header: string | string[] | undefined): Record<string, unknown> | null {
  if (typeof header !== 'string' || header === '') return null
  return JSON.parse(header) as Record<string, unknown>
}

/**
 * Surcharge de config **par requête**, pour tester un flag fermé
 * (`registration.enabled`…) sans redémarrer de serveur ni gêner les specs qui
 * tournent en parallèle : seule la requête qui porte l'en-tête voit la valeur.
 *
 * Ne vaut que pour les lectures `config.get(...)` faites pendant la requête
 * (middleware `registrationOpen`, props partagées) ; une config importée comme
 * module (`#config/billing`) est figée au démarrage.
 */
export async function installConfigOverrides(): Promise<void> {
  const config = app.config
  const get = config.get.bind(config)
  config.get = ((key: string, defaultValue?: unknown) => {
    const overrides = store.getStore()
    if (overrides && Object.hasOwn(overrides, key)) return overrides[key]
    return get(key, defaultValue)
  }) as typeof config.get

  // `starting` : le serveur HTTP Node n'est pas encore créé, il liera cette version.
  const server = await app.container.make('server')
  const handle = server.handle.bind(server)
  server.handle = (req: IncomingMessage, res: ServerResponse) => {
    const overrides = parse(req.headers[CONFIG_OVERRIDE_HEADER])
    return overrides ? store.run(overrides, () => handle(req, res)) : handle(req, res)
  }
}
