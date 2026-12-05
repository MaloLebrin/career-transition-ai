import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'
import type { HarnessClient } from '../../support/harness_client.js'
import type { Page } from '@playwright/test'

const SENT_MESSAGE =
  'Si un compte correspond à cette adresse, un lien de réinitialisation vient de lui être envoyé.'

async function requestReset(page: Page, email: string) {
  await visit(page, '/auth/forgot-password')
  await field(page, 'Email').fill(email)
  await page.getByRole('button', { name: 'Recevoir le lien' }).click()
  await expect(page.getByRole('status')).toHaveText(SENT_MESSAGE)
}

async function resetLink(harness: HarnessClient, email: string): Promise<string> {
  const mail = await harness.lastMail(email)
  const link = mail?.links.find((url) => url.includes('/auth/password-reset/'))
  expect(link, 'lien de réinitialisation dans l’e-mail').toBeDefined()
  return new URL(link!).pathname
}

async function chooseNewPassword(page: Page, password: string) {
  await field(page, 'Nouveau mot de passe').fill(password)
  await field(page, 'Confirmer le mot de passe').fill(password)
  await page.getByRole('button', { name: 'Enregistrer mon mot de passe' }).click()
}

test.describe('mot de passe oublié', () => {
  test('le lien reçu permet de choisir un nouveau mot de passe', async ({ page, harness }) => {
    const { advisor } = await harness.scenario('advisor')
    await page.goto('/auth/login')
    await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click()
    await expect(page).toHaveURL('/auth/forgot-password')

    await requestReset(page, advisor.email)
    await visit(page, await resetLink(harness, advisor.email))
    await chooseNewPassword(page, 'nouveau-secret-42')

    await expect(page).toHaveURL(/\/auth\/login/)
    await expect(page.getByRole('status')).toHaveText(
      'Mot de passe modifié. Vous pouvez vous connecter.'
    )

    const login = new LoginPage(page)
    await login.submit({ email: advisor.email, password: advisor.password })
    await expect(page.getByRole('alert').first()).toBeVisible()

    await login.login({ email: advisor.email, password: 'nouveau-secret-42' })
    await expect(page).toHaveURL(/\/dashboard\/conseiller$/)
  })

  test('un lien déjà utilisé est refusé', async ({ page, harness, signOutBrowser }) => {
    const { advisor } = await harness.scenario('advisor')
    await requestReset(page, advisor.email)
    const link = await resetLink(harness, advisor.email)
    await visit(page, link)
    await chooseNewPassword(page, 'nouveau-secret-42')
    await expect(page).toHaveURL(/\/auth\/login/)

    await signOutBrowser()
    await visit(page, link)
    await expect(page.getByRole('heading', { name: 'Lien invalide' })).toBeVisible()
  })

  test('un lien expiré propose une nouvelle demande', async ({ page, harness }) => {
    const { advisor } = await harness.scenario('advisor')
    await requestReset(page, advisor.email)
    const link = await resetLink(harness, advisor.email)
    await harness.expirePasswordResets(advisor.email)

    await visit(page, link)
    await expect(page.getByRole('heading', { name: 'Lien expiré' })).toBeVisible()
    await page.getByRole('link', { name: 'Demander un nouveau lien' }).click()
    await expect(page).toHaveURL('/auth/forgot-password')
  })

  test('une adresse inconnue reçoit la même réponse, sans e-mail', async ({ page, harness }) => {
    const email = 'personne.inconnue@example.test'
    await requestReset(page, email)
    expect(await harness.mails(email)).toEqual([])
  })
})
