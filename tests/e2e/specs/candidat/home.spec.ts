import { expect, test } from '../../fixtures.js'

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
    await expect(page.getByText('Bilan de départ')).toBeVisible()
    await expect(page.getByText('Projet professionnel')).toBeVisible()
    await expect(page.getByText('Verrouillée')).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Progression des exercices' })).toBeVisible()

    await page.getByRole('link', { name: /Voir tous les exercices/ }).click()
    await expect(page).toHaveURL(/\/dashboard\/candidat\/exercises$/)
    await expect(page.getByRole('heading', { name: 'Tous les exercices' })).toBeVisible()
  })
})
