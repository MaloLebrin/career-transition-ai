import { expect, test } from '../../fixtures.js'

const MARKETING_PAGES = [
  '/',
  '/parcours',
  '/methodologie',
  '/offre',
  '/tarifs',
  '/cabinets',
  '/cabinets/tarifs',
  '/qui-sommes-nous',
  '/contact',
  '/mentions-legales',
  '/confidentialite',
  '/securite',
  '/cgu',
  '/cgv',
  '/auth/login',
]

test.describe('pages publiques', () => {
  for (const path of MARKETING_PAGES) {
    test(`${path} s'affiche sans erreur`, async ({ page }) => {
      const response = await page.goto(path)
      expect(response?.status()).toBe(200)
      await expect(page.locator('h1').first()).toBeVisible()
      // Hydratation React terminée : Inertia a monté l'application.
      await expect(page.locator('#app[data-page], [data-page]').first()).toBeAttached()
    })
  }

  test('/particuliers redirige vers l’accueil', async ({ page }) => {
    await page.goto('/particuliers')
    await expect(page).toHaveURL('/')
  })

  test('une URL inconnue rend la page 404', async ({ page }) => {
    const response = await page.goto('/cette-page-n-existe-pas')
    expect(response?.status()).toBe(404)
  })
})

test.describe('points de contrôle', () => {
  test('/health répond ok', async ({ request }) => {
    const response = await request.get('/health')
    expect(response.ok()).toBe(true)
    expect(await response.json()).toMatchObject({ isHealthy: true })
  })

  test('/robots.txt et /sitemap.xml sont servis', async ({ request }) => {
    const robots = await request.get('/robots.txt')
    expect(robots.ok()).toBe(true)
    expect(await robots.text()).toContain('User-agent')

    const sitemap = await request.get('/sitemap.xml')
    expect(sitemap.ok()).toBe(true)
    expect(await sitemap.text()).toContain('<urlset')
  })
})
