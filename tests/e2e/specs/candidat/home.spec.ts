import { expect, test } from '../../fixtures.js'
import { AA_TEXT_CONTRAST, contrastRatio, pageWidth } from '../../pages/readability.js'

test.describe('feuille de route du candidat', () => {
  test('les étapes du plan, ouvertes et verrouillées, mènent aux exercices', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2b-with-plan', {
      unlocked: ['motivation', 'values'],
      locked: ['disc'],
    })
    await loginAs(candidate, '/dashboard/candidat')

    await expect(page.getByText('Ma Feuille de Route')).toBeVisible()
    // Une étape par rendez-vous, dans l'ordre du plan ; la seconde est verrouillée.
    await expect(page.getByRole('heading', { name: 'RDV 1' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'RDV 2' })).toBeVisible()
    await expect(page.getByText('Verrouillée')).toHaveCount(1)
    await expect(page.getByRole('progressbar', { name: 'Progression des exercices' })).toBeVisible()

    await page.getByRole('link', { name: /Voir tous les exercices/ }).click()
    await expect(page).toHaveURL(/\/dashboard\/candidat\/exercises$/)
    await expect(page.getByRole('heading', { name: 'Tous les exercices' })).toBeVisible()
  })

  // Non-régression : la couleur globale des titres l'emportait sur le blanc hérité du bandeau.
  for (const width of [1280, 390, 320]) {
    test(`${width} px : le bandeau d’accueil est lisible et tient dans l’écran`, async ({
      page,
      harness,
      loginAs,
    }) => {
      await page.setViewportSize({ width, height: 844 })
      const { candidate } = await harness.scenario('b2b-long-profile')
      await loginAs(candidate, '/dashboard/candidat')

      const title = page.getByRole('heading', { name: /^Hello, / })
      await expect(title).toHaveCSS('color', 'rgb(255, 255, 255)')
      const texts = [
        title,
        page.getByText(/^Votre transition vers/),
        page.getByRole('button', { name: 'Mon Profil Vitaminé' }),
        page.getByRole('button', { name: 'Ma synthèse' }),
        page.getByRole('button', { name: 'Discuter avec un expert' }),
      ]
      for (const text of texts) {
        expect(await contrastRatio(text)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
        // Le bandeau est en `overflow-hidden` : un texte trop large y serait coupé sans défilement.
        const box = (await text.boundingBox())!
        expect(box.x + box.width).toBeLessThanOrEqual(width)
        expect(await text.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      }
      expect(await pageWidth(page)).toBe(width)
    })
  }
})
