/*
|--------------------------------------------------------------------------
| Serveur HTTP des tests E2E (Playwright)
|--------------------------------------------------------------------------
|
| Copie de `bin/server.ts` qui, avant de servir la première requête :
| - remplace Stripe et Cloudinary par les fakes en mémoire de `tests/support` ;
| - détourne les e-mails vers une boîte lisible par les tests ;
| - enregistre les routes de pilotage `/__e2e/*` (scénarios, connexion rapide,
|   boîte mail, paiement simulé).
|
| Rien de tout cela n'existe dans le build de production : ce fichier n'est
| lancé que par `playwright.config.ts` (`webServer`), avec `ts-exec`.
| Voir docs/E2E.md.
*/

import 'reflect-metadata'
import { Ignitor, prettyPrintError } from '@adonisjs/core'

const APP_ROOT = new URL('../../../', import.meta.url)

const IMPORTER = (filePath: string) => {
  if (filePath.startsWith('./') || filePath.startsWith('../')) {
    return import(new URL(filePath, APP_ROOT).href)
  }
  return import(filePath)
}

new Ignitor(APP_ROOT, { importer: IMPORTER })
  .tap((app) => {
    app.booting(async () => {
      await import('#start/env')
    })
    // `starting` : services (router…) prêts, routes pas encore figées par
    // `router.commit()` — le bon moment pour ajouter les routes de pilotage.
    app.starting(async () => {
      if (app.inProduction) {
        throw new Error('Le serveur E2E refuse de démarrer avec NODE_ENV=production')
      }
      const { installE2eHarness } = await import('./harness.js')
      await installE2eHarness()
    })
    app.listen('SIGTERM', () => app.terminate())
    app.listen('SIGINT', () => app.terminate())
  })
  .httpServer()
  .start()
  .catch((error) => {
    process.exitCode = 1
    prettyPrintError(error)
  })
