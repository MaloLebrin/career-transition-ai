import { test } from '@playwright/test'

/**
 * Premier passage de Vite (mode middleware) : compilation des pages et
 * pré-bundling des dépendances, qui peut recharger la page. Fait une fois
 * avant les specs pour qu'aucun ne subisse ce rechargement.
 */
const PAGES = ['/', '/auth/login', '/contact', '/inscription']

test('préchauffe Vite', async ({ page }) => {
  test.setTimeout(180_000)
  for (const path of PAGES) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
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
    await page.goto(`/__e2e/login?${new URLSearchParams({ email: account.email })}`)
    await page.waitForLoadState('networkidle')
  }
})
