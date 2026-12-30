import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { uniqueEmail, uniqueSuffix } from '../../support/data.js'
import type { Page } from '@playwright/test'

async function fillCabinetForm(page: Page, values: { email: string; password?: string }) {
  await field(page, 'Organisation / Cabinet').fill(`Cabinet E2E ${uniqueSuffix()}`)
  await field(page, 'Nom complet').fill('Dominique Bernard')
  await field(page, 'Email').fill(values.email)
  await field(page, 'Mot de passe').fill(values.password ?? 'motdepasse-solide')
}

function acceptTerms(page: Page) {
  return page.getByRole('checkbox', { name: /J’ai lu et j’accepte/ }).check()
}

test.describe('inscription d’un cabinet', () => {
  test('un conseiller crée son cabinet et arrive dans son espace', async ({ page }) => {
    const email = uniqueEmail('cabinet')
    await visit(page, '/auth/register')
    await fillCabinetForm(page, { email })
    await acceptTerms(page)
    await page.getByRole('button', { name: 'Créer mon compte' }).click()

    await expect(page).toHaveURL(/\/dashboard\/conseiller$/)
  })

  test('une adresse déjà utilisée est refusée', async ({ page, harness }) => {
    const { advisor } = await harness.scenario('advisor')
    await visit(page, '/auth/register')
    // Casse ignorée : une adresse = un compte sur toute la plateforme (#169).
    await fillCabinetForm(page, { email: advisor.email.toUpperCase() })
    await acceptTerms(page)
    await page.getByRole('button', { name: 'Créer mon compte' }).click()

    await expect(page.getByText('Cet email est déjà utilisé.')).toBeVisible()
    await expect(page).toHaveURL(/\/auth\/register/)
  })

  test('sans accepter les CGU, le compte n’est pas créé (#227)', async ({ page }) => {
    await visit(page, '/auth/register')
    await fillCabinetForm(page, { email: uniqueEmail('cabinet') })
    await page.getByRole('button', { name: 'Créer mon compte' }).click()

    await expect(page.getByText('Acceptez les conditions d’utilisation')).toBeVisible()
    await expect(page).toHaveURL(/\/auth\/register/)
  })

  test('un mot de passe trop court est signalé', async ({ page }) => {
    await visit(page, '/auth/register')
    await fillCabinetForm(page, { email: 'court@example.test', password: '1234567' })
    await acceptTerms(page)
    await page.getByRole('button', { name: 'Créer mon compte' }).click()

    await expect(field(page, 'Mot de passe')).toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL(/\/auth\/register/)
  })
})
