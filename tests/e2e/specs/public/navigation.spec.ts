import { expect, test } from '../../fixtures.js'
import { visit } from '../../pages/hydration.js'

/**
 * Liens internes des pages d'entrée (en-tête, contenu, pied de page) : aucun
 * ne doit mener à une 404 ou une 500. Les ancres et liens externes sont ignorés.
 */
const ENTRY_PAGES = ['/', '/cabinets', '/tarifs', '/contact']

test.describe('liens internes', () => {
  for (const entry of ENTRY_PAGES) {
    test(`les liens de ${entry} mènent tous à une page`, async ({ page, request }) => {
      await visit(page, entry)
      const hrefs = await page
        .locator('a[href^="/"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
      const internal = [...new Set(hrefs.map((href) => href.split('#')[0]).filter(Boolean))]
      expect(internal.length).toBeGreaterThan(0)

      for (const href of internal) {
        const response = await request.get(href, { maxRedirects: 5 })
        expect(response.status(), `${entry} → ${href}`).toBeLessThan(400)
      }
    })
  }

  test('le lien « Espace cabinet » de la connexion mène aux cabinets', async ({ page }) => {
    await visit(page, '/auth/login')
    await page.getByRole('link', { name: 'Espace cabinet' }).click()
    await expect(page).toHaveURL('/cabinets')
  })
})
