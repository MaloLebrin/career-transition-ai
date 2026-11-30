import { test, type Page } from '@playwright/test'
import { waitForHydration } from '../pages/hydration.js'

/**
 * Premier passage de Vite (mode middleware) : compilation des pages et
 * pré-bundling des dépendances, qui peut recharger la page. Fait une fois
 * avant les specs pour qu'aucun ne subisse ce rechargement.
 *
 * Chaque page doit s'hydrater (pas seulement atteindre `networkidle`) : une
 * ré-optimisation des dépendances en cours laisse la page sur des modules
 * périmés, d'où quelques rechargements. Si elle ne s'hydrate toujours pas, le
 * serveur est cassé : le préchauffage échoue et Playwright saute toutes les
 * zones qui en dépendent, au lieu de laisser chaque spec attendre son timeout
 * jusqu'à la limite du job CI.
 */
const PAGES = ['/', '/auth/login', '/contact', '/inscription']

const ATTEMPTS = 3

async function warm(page: Page, path: string) {
  await page.goto(path)
  for (let attempt = 1; ; attempt++) {
    try {
      await waitForHydration(page, { timeout: 20_000 })
      return
    } catch (error) {
      if (attempt === ATTEMPTS) throw error
      await page.reload()
    }
  }
}

test('préchauffe Vite', async ({ page }) => {
  test.setTimeout(180_000)
  for (const path of PAGES) {
    await warm(page, path)
  }
})

test('préchauffe les espaces connectés', async ({ page, request }) => {
  test.setTimeout(180_000)
  const response = await request.post('/__e2e/scenarios/one-per-role')
  const accounts = (await response.json()) as Record<string, { email: string } | number>
  for (const account of Object.values(accounts)) {
    if (typeof account === 'number') continue
    await page.goto('about:blank')
    await page.context().clearCookies()
    await warm(page, `/__e2e/login?${new URLSearchParams({ email: account.email })}`)
  }
})
