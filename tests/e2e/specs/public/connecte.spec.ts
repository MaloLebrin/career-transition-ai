import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { uniqueEmail } from '../../support/data.js'

/**
 * Pages publiques lues connecté (#224) : elles s'affichent, « Mon espace » y ramène,
 * et aucun de leurs liens ne renvoie sans explication vers le tableau de bord.
 */
const CONTENT_PAGES = [
  '/parcours',
  '/methodologie',
  '/offre',
  '/tarifs',
  '/cabinets',
  '/cabinets/tarifs',
  '/qui-sommes-nous',
  '/contact',
  '/confidentialite',
  '/cgv',
]

test.describe('pages publiques, utilisateur connecté', () => {
  test('un candidat passe des CGU à la confidentialité puis revient à son espace', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2b-candidate')
    await loginAs(candidate, '/cgu')

    await page
      .getByRole('contentinfo')
      .getByRole('link', { name: 'Politique de confidentialité' })
      .click()
    await expect(page).toHaveURL('/confidentialite')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Se connecter' })).toHaveCount(0)

    await page.getByRole('banner').getByRole('link', { name: 'Mon espace', exact: true }).click()
    await expect(page).toHaveURL('/dashboard/candidat')
  })

  test('sur mobile, onboarding non terminé : page légale puis « Mon espace » dans le menu', async ({
    page,
    harness,
    loginAs,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const { candidate } = await harness.scenario('b2b-candidate', { onboarded: false })
    await loginAs(candidate, '/mentions-legales')
    await expect(page).toHaveURL('/mentions-legales')

    await page.getByRole('button', { name: 'Ouvrir le menu' }).click()
    await page.getByRole('dialog').getByRole('link', { name: 'Mon espace' }).click()
    await expect(page).toHaveURL('/dashboard/candidat/onboarding')
  })

  test('seuls « Mon espace » et le logo mènent au tableau de bord', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor } = await harness.scenario('b2b-candidate')
    await loginAs(advisor)

    const targets = new Set<string>()
    for (const path of CONTENT_PAGES) {
      await visit(page, path)
      await expect(page).toHaveURL(path)
      const hrefs = await page
        .locator('a[href^="/"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
      for (const href of hrefs) targets.add(href.split('#')[0])
    }
    targets.delete('/dashboard')
    expect(targets.size).toBeGreaterThan(0)

    for (const href of targets) {
      const response = await page.request.get(href)
      expect(response.status(), href).toBe(200)
      expect(new URL(response.url()).pathname, 'page servie sans redirection').toBe(href)
    }
  })

  test('le formulaire de contact s’envoie connecté', async ({ page, harness, loginAs }) => {
    const { advisor } = await harness.scenario('b2b-candidate')
    const email = uniqueEmail('contact')
    await loginAs(advisor, '/contact')

    await field(page, 'Nom').fill('Camille Martin')
    await field(page, 'Email').fill(email)
    await field(page, 'Message').fill('Bonjour, une question sur mon abonnement cabinet.')
    await page.getByRole('button', { name: 'Envoyer le message' }).click()

    await expect(page.getByRole('status')).toContainText('Message envoyé !')
    await expect(page).toHaveURL('/contact')
    expect(await harness.lastMail(email)).toBeDefined()
  })
})
