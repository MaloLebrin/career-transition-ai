import { expect, test } from '../../fixtures.js'
import { LoginPage } from '../../pages/login_page.js'
import type { E2eAccount } from '../../support/harness_client.js'
import type { Page } from '@playwright/test'

function submitLogin(page: Page, account: Pick<E2eAccount, 'email' | 'password'>) {
  return new LoginPage(page).login(account)
}

test.describe('connexion par le formulaire', () => {
  test('chaque rôle arrive dans son espace', async ({ page, harness, signOutBrowser }) => {
    const accounts = await harness.scenario('one-per-role')
    const expectations: [E2eAccount, RegExp][] = [
      [accounts.candidate, /\/dashboard\/candidat$/],
      [accounts.b2c, /\/dashboard\/candidat$/],
      [accounts.advisor, /\/dashboard\/conseiller$/],
      [accounts.admin, /\/dashboard\/conseiller$/],
      [accounts.superAdmin, /\/dashboard\/super-admin$/],
    ]

    for (const [account, url] of expectations) {
      await signOutBrowser()
      await submitLogin(page, account)
      await expect(page, `connexion de ${account.role}`).toHaveURL(url)
    }
  })

  test('un mauvais mot de passe est refusé', async ({ page, harness }) => {
    const { advisor } = await harness.scenario('advisor')
    await submitLogin(page, { email: advisor.email, password: 'mauvais-mot-de-passe' })
    await expect(page).toHaveURL(/\/auth\/login/)
    await expect(page.getByRole('alert').first()).toBeVisible()
  })

  test('déconnexion par la modale de confirmation', async ({ page, harness }) => {
    const { advisor } = await harness.scenario('advisor')
    await submitLogin(page, advisor)
    await expect(page).toHaveURL(/\/dashboard\/conseiller$/)

    await page.getByRole('button', { name: /Quitter|Déconnexion/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Déconnexion' })
    await expect(dialog).toBeVisible()

    await dialog.getByRole('button', { name: 'Annuler' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('button', { name: /Quitter|Déconnexion/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Se déconnecter' }).click()
    await expect(page).not.toHaveURL(/\/dashboard/)

    await page.goto('/dashboard/conseiller')
    await expect(page).toHaveURL(/\/auth\/login/)
  })

  test('un visiteur est renvoyé vers la connexion', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/auth\/login/)
  })
})

test.describe('cloisonnement des espaces', () => {
  test('un rôle ne voit pas l’espace d’un autre', async ({
    page,
    harness,
    loginAs,
    signOutBrowser,
  }) => {
    const accounts = await harness.scenario('one-per-role')
    const forbidden: [E2eAccount, string][] = [
      [accounts.candidate, '/dashboard/conseiller'],
      [accounts.candidate, '/dashboard/super-admin'],
      [accounts.advisor, '/dashboard/super-admin'],
      [accounts.advisor, '/dashboard/candidat'],
      [accounts.admin, '/dashboard/super-admin'],
    ]

    for (const [account, path] of forbidden) {
      await signOutBrowser()
      await loginAs(account, path)
      await expect(
        page.getByRole('heading', { name: 'Accès refusé' }),
        `${account.role} sur ${path}`
      ).toBeVisible()
    }
  })
})
