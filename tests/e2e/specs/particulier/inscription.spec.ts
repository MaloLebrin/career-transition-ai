import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'
import { uniqueEmail } from '../../support/data.js'

/** Entrée d'un particulier dans l'application (#93, #98, #100, #101). */
test('inscription, adresse vérifiée, exercices offerts ouverts et forfait verrouillé', async ({
  page,
  harness,
  withOwnClientIp,
}) => {
  await withOwnClientIp()
  const email = uniqueEmail('particulier')
  await visit(page, '/inscription')
  await field(page, 'Nom complet').fill('Claire Moreau')
  await field(page, 'Email').fill(email)
  await field(page, 'Mot de passe').fill('mon-secret-2026')
  await page.getByRole('checkbox', { name: /conditions générales d’utilisation/ }).check()
  await page.getByRole('button', { name: 'Créer mon compte' }).click()

  await page.getByRole('button', { name: 'Compléter mon Profil' }).click()
  await page.getByRole('button', { name: 'Saisir manuellement (Plus long)' }).click()
  await field(page, 'Poste actuel').fill('Comptable')
  await field(page, 'Cible professionnelle').fill('Contrôleuse de gestion')
  await page.getByRole('button', { name: 'Sauvegarder' }).click()
  await expect(page).toHaveURL(/\/dashboard\/candidat$/)

  const banner = page.getByRole('status', { name: 'Confirmez votre adresse e-mail' })
  await expect(banner).toBeVisible()

  // Adresse non vérifiée : les exercices offerts restent accessibles, le paiement non.
  const exercises = page.getByRole('list', { name: 'Vos exercices' })
  await expect(exercises.getByText('Gratuit', { exact: true })).toHaveCount(2)
  await expect(exercises.getByRole('link', { name: /^Débloquer : / }).first()).toBeVisible()
  await visit(page, '/dashboard/candidat/offre')
  await expect(page.getByRole('button', { name: /^Payer/ })).toBeDisabled()

  await visit(page, await harness.linkPath(email, '/auth/verify-email/'))
  await visit(page, '/dashboard/candidat')
  await expect(banner).toHaveCount(0)
  await visit(page, '/dashboard/candidat/offre')
  await expect(page.getByRole('button', { name: /^Payer/ })).toBeEnabled()
})

test('résultat du forfait verrouillé : ni l’analyse ni les données n’arrivent au navigateur', async ({
  page,
  harness,
  loginAs,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate', { completed: true })
  await loginAs(candidate)
  for (const path of ['/dashboard/candidat', '/dashboard/candidat/exercises/personality']) {
    const response = await page.request.get(path)
    const html = await response.text()
    expect(html, path).not.toContain('ANALYSE-RESERVEE-AU-FORFAIT')
  }
  await visit(page, '/dashboard/candidat/exercises/personality')
  await expect(page.getByRole('link', { name: 'Débloquer mes résultats' }).first()).toBeVisible()
})

test('fiche archivée : le particulier garde son accès, contrairement au candidat de cabinet', async ({
  page,
  harness,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate', { archived: true })
  await new LoginPage(page).login(candidate)
  await expect(page).toHaveURL(/\/dashboard\/candidat$/)
  await expect(page.getByRole('list', { name: 'Vos exercices' })).toBeVisible()
})
