import { test as base, expect, type Page } from '@playwright/test'
import { waitForHydration } from './pages/hydration.js'
import { CONFIG_OVERRIDE_HEADER } from './support/protocol.js'
import { type E2eAccount, HarnessClient } from './support/harness_client.js'

/**
 * Fixtures communes des specs E2E :
 * - `harness` : pilote le serveur E2E (scénarios, boîte mail, Stripe simulé) ;
 * - `loginAs` : ouvre une session sans passer par le formulaire (les specs
 *   d'authentification, elles, utilisent le vrai formulaire) ;
 * - `pageErrors` (automatique) : un spec échoue sur toute erreur JS non
 *   interceptée, erreur console ou réponse 5xx de l'application.
 */
interface Fixtures {
  harness: HarnessClient
  loginAs: (account: Pick<E2eAccount, 'email'>, redirect?: string) => Promise<void>
  /**
   * Termine la session du navigateur pour enchaîner un autre compte. Quitte
   * d'abord la page : une requête encore en vol (flux SSE Transmit…) pourrait
   * sinon reposer l'ancien cookie `XSRF-TOKEN` par-dessus la nouvelle session.
   */
  signOutBrowser: () => Promise<void>
  pageErrors: string[]
  /**
   * Surcharge de config pour les requêtes de cette page seulement (en-tête lu
   * par `tests/e2e/server/config_overrides.ts`) : ex. un flag d'inscription fermé.
   */
  withConfig: (overrides: Record<string, unknown>) => Promise<void>
}

/**
 * Bruit console toléré. Toute entrée « défaut connu » doit disparaître avec
 * son correctif : la liste ne sert pas à faire taire une régression.
 */
const IGNORED_CONSOLE_ERRORS = [
  // Ressource 4xx volontaire (page 403/404 testée) : déjà vérifiée par le spec.
  /Failed to load resource: the server responded with a status of 4\d\d/,
  // Défaut connu : l'avatar de l'en-tête (`layout/header/Avatar.tsx`) charge
  // une image api.dicebear.com que la CSP (`config/shield.ts`, img-src) bloque.
  /api\.dicebear\.com.*violates the following Content Security Policy/,
  // Avertissement React de dev émis par `@headlessui/react` (Combobox) : le
  // composant racine rend un Fragment qui reçoit une `ref`. Absent du build de prod.
  /Invalid prop `%s` supplied to `React\.Fragment`.*\bref\b/,
]

export const test = base.extend<Fixtures>({
  harness: async ({ request }, use) => {
    const harness = new HarnessClient(request)
    await harness.clearRateLimits()
    await use(harness)
  },

  signOutBrowser: async ({ page }, use) => {
    await use(async () => {
      await page.goto('about:blank')
      await page.context().clearCookies()
    })
  },

  withConfig: async ({ page, baseURL }, use) => {
    await use(async (overrides) => {
      // Requêtes vers l'app seulement : sur une autre origine (Google Fonts),
      // l'en-tête inconnu déclencherait un refus CORS.
      await page.route(`${baseURL}/**`, (route) =>
        route.continue({
          headers: {
            ...route.request().headers(),
            [CONFIG_OVERRIDE_HEADER]: JSON.stringify(overrides),
          },
        })
      )
    })
  },

  loginAs: async ({ page }, use) => {
    await use(async (account, redirect = '/dashboard') => {
      const params = new URLSearchParams({ email: account.email, redirect })
      await page.goto(`/__e2e/login?${params}`)
      await waitForHydration(page)
    })
  },

  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      watch(page, errors)
      await use(errors)
      expect(errors, 'erreurs navigateur ou réponses 5xx pendant le test').toEqual([])
    },
    { auto: true },
  ],
})

function watch(page: Page, errors: string[]) {
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (IGNORED_CONSOLE_ERRORS.some((pattern) => pattern.test(text))) return
    errors.push(`console: ${text}`)
  })
  page.on('response', (response) => {
    if (response.status() >= 500) errors.push(`HTTP ${response.status()} ${response.url()}`)
  })
}

export { expect }
