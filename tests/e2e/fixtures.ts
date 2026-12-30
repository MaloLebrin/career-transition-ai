import { test as base, expect, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { waitForHydration } from './pages/hydration.js'
import { CONFIG_OVERRIDE_HEADER, RATE_LIMIT_CLIENT_NETWORK } from './support/protocol.js'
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
  /**
   * Adresse IP propre à ce test, pour épuiser un quota de `start/limiter.ts` sans gêner les specs
   * parallèles (même IP locale) ni voir ses compteurs effacés par leur `clearRateLimits()`.
   */
  withOwnClientIp: () => Promise<void>
  /**
   * Second navigateur, à la session indépendante (ex. le candidat pendant que
   * `page` est le conseiller), surveillé comme `page` (erreurs JS, console, 5xx).
   */
  otherBrowser: {
    page: Page
    loginAs: (account: Pick<E2eAccount, 'email'>, redirect?: string) => Promise<void>
  }
}

/**
 * Bruit console toléré. Toute entrée « défaut connu » doit disparaître avec
 * son correctif : la liste ne sert pas à faire taire une régression.
 */
const IGNORED_CONSOLE_ERRORS = [
  // Ressource 4xx volontaire (page 403/404 testée) : déjà vérifiée par le spec.
  /Failed to load resource: the server responded with a status of 4\d\d/,
  // Avertissement React de dev interne à `@headlessui/react` 2.2.9 (un composant
  // `forwardRef` des options du Combobox rend un Fragment qui reçoit une `ref`).
  // Absent du build de prod ; à retirer quand la bibliothèque le corrige.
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

  withOwnClientIp: async ({ page, baseURL }, use) => {
    await use(async () => {
      const suffix = randomBytes(8).toString('hex').match(/.{4}/g)!.join(':')
      const ip = `${RATE_LIMIT_CLIENT_NETWORK}:${suffix}`
      await page.route(`${baseURL}/**`, (route) =>
        route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } })
      )
    })
  },

  loginAs: async ({ page }, use) => {
    await use((account, redirect) => openSession(page, account, redirect))
  },

  otherBrowser: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({
      baseURL,
      locale: 'fr-FR',
      timezoneId: 'Europe/Paris',
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    const errors: string[] = []
    watch(page, errors)
    await use({ page, loginAs: (account, redirect) => openSession(page, account, redirect) })
    await context.close()
    expect(errors, 'erreurs du second navigateur').toEqual([])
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

async function openSession(
  page: Page,
  account: Pick<E2eAccount, 'email'>,
  redirect = '/dashboard'
): Promise<void> {
  const params = new URLSearchParams({ email: account.email, redirect })
  await page.goto(`/__e2e/login?${params}`)
  await waitForHydration(page)
}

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
