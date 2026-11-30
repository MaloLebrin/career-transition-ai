import { expect, test } from '../../fixtures.js'
import { visit } from '../../pages/hydration.js'

/**
 * Inscriptions fermées (défaut en production) : `REGISTRATION_ENABLED` et
 * `B2C_REGISTRATION_ENABLED`, simulés par requête (`withConfig`) — les autres
 * specs, en parallèle, gardent les inscriptions ouvertes.
 */
test.describe('inscriptions fermées', () => {
  test('le formulaire cabinet renvoie vers la connexion', async ({ page, withConfig }) => {
    await withConfig({ 'registration.enabled': false })
    await page.goto('/auth/register')

    await expect(page).toHaveURL(/\/auth\/login/)
    await expect(page.getByRole('alert')).toContainText('Les inscriptions sont fermées.')
  })

  test('le formulaire particulier renvoie vers la connexion', async ({ page, withConfig }) => {
    await withConfig({ 'registration.candidateEnabled': false })
    await page.goto('/inscription')

    await expect(page).toHaveURL(/\/auth\/login/)
    await expect(page.getByRole('alert')).toContainText(
      'Les inscriptions des particuliers ne sont pas encore ouvertes.'
    )
  })

  test('la connexion masque « Créer mon compte » quand les particuliers sont fermés', async ({
    page,
    withConfig,
  }) => {
    await visit(page, '/auth/login')
    await expect(page.getByRole('link', { name: 'Créer mon compte' })).toBeVisible()

    await withConfig({ 'registration.candidateEnabled': false })
    await visit(page, '/auth/login')
    await expect(page.getByRole('link', { name: 'Créer mon compte' })).toBeHidden()
  })
})
