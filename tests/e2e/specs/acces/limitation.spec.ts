import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'

/** Limitation de débit vue par une personne (#172) ; quotas et clés : `security/rate_limiting.spec.ts`. */
test('connexion : au sixième essai, un message dit de patienter, même avec le bon mot de passe', async ({
  page,
  harness,
  withOwnClientIp,
}) => {
  await withOwnClientIp()
  const { advisor } = await harness.scenario('advisor')
  const login = new LoginPage(page)
  await login.goto()
  const attempt = async (password: string) => {
    const answered = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/auth/login')
    )
    await login.submit({ email: advisor.email, password })
    await answered
  }
  for (let i = 0; i < 5; i++) await attempt('mauvais-mot-de-passe')
  await expect(page.getByText(/Trop de tentatives/)).toHaveCount(0)

  await attempt(advisor.password)
  await expect(page.getByText(/Trop de tentatives\. Réessayez dans/).first()).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/login$/)
})

test('contact : le quota atteint, la saisie est conservée', async ({ page, withOwnClientIp }) => {
  await withOwnClientIp()
  const message = 'Bonjour, pouvez-vous me rappeler ?'
  const send = async () => {
    await visit(page, '/contact')
    await field(page, 'Nom').fill('Claire Moreau')
    await field(page, 'Email').fill('claire.moreau@example.test')
    await field(page, 'Message').fill(message)
    await page.getByRole('button', { name: /Envoyer/ }).click()
  }
  for (let i = 0; i < 3; i++) {
    await send()
    await expect(page.getByText(/Message envoyé|Merci/).first()).toBeVisible()
  }
  await send()
  await expect(page.getByText(/Trop de tentatives/).first()).toBeVisible()
  await expect(field(page, 'Message')).toHaveValue(message)
})
