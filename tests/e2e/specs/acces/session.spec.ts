import { expect, test } from '../../fixtures.js'
import { LoginPage } from '../../pages/login_page.js'

/** Session expirée (deux jours sans activité) pendant que la page reste ouverte. */
test('session expirée : l’action renvoie à la connexion, puis le compte se reconnecte', async ({
  page,
  context,
  harness,
  loginAs,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate')
  await loginAs(candidate, '/dashboard/candidat/chat')
  const message = page.getByRole('textbox', { name: 'Votre message' })
  await message.fill('Message non envoyé')

  await context.clearCookies({ name: 'adonis-session' })
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page).toHaveURL(/\/auth\/login$/)
  await expect(page.getByText('Connectez-vous pour continuer.').first()).toBeVisible()

  await new LoginPage(page).submit(candidate)
  await expect(page).toHaveURL(/\/dashboard\/candidat$/)
})
