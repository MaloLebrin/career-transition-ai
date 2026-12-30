import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { pageWidth, phone } from '../../pages/readability.js'
import { uniqueEmail } from '../../support/data.js'

/** Adresse mal saisie à l'inscription (#236) : le particulier s'en sort seul. */

const PASSWORD = 'motdepasse-solide'
const ONBOARDING = /\/dashboard\/candidat\/onboarding$/

async function signUp(page: Page, email: string) {
  await visit(page, '/inscription')
  await field(page, 'Nom complet').fill('Camille Durand')
  await field(page, 'Email').fill(email)
  await field(page, 'Mot de passe').fill(PASSWORD)
  await page.getByRole('checkbox').first().check()
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page).toHaveURL(ONBOARDING)
  // Le défilement du formulaire d'inscription n'est pas gardé : le bandeau se voit d'emblée.
  await expect(page.getByText('Confirmez votre adresse e-mail')).toBeInViewport()
}

test('de l’inscription avec une faute de frappe jusqu’au paiement', async ({ page, harness }) => {
  const [typo, right] = [uniqueEmail('faute'), uniqueEmail('juste')]
  await signUp(page, typo)
  const oldLink = await harness.linkPath(typo, '/auth/verify-email/')

  // Saisie en cours dans l'assistant : la correction ne doit pas la perdre.
  await page.getByRole('button', { name: 'Compléter mon Profil' }).click()
  await page.getByRole('button', { name: 'Saisir manuellement (Plus long)' }).click()
  await field(page, 'Poste actuel').fill('Comptable')

  await page.getByRole('button', { name: 'La corriger' }).click()
  const dialog = page.getByRole('dialog', { name: 'Corriger mon adresse e-mail' })
  await field(dialog, 'Nouvelle adresse e-mail').fill(right)
  await field(dialog, 'Mot de passe actuel').fill(PASSWORD)
  await dialog.getByRole('button', { name: 'Envoyer le lien de confirmation' }).click()
  await expect(dialog).toContainText(right)
  await dialog.getByRole('button', { name: 'Fermer' }).click()

  await expect(page.getByRole('status', { name: 'Confirmez votre adresse e-mail' })).toContainText(
    `Correction en attente pour ${right}`
  )
  await expect(field(page, 'Poste actuel')).toHaveValue('Comptable')
  await field(page, 'Cible professionnelle').fill('Contrôleuse de gestion')
  await page.getByRole('button', { name: 'Sauvegarder' }).click()
  await expect(page).toHaveURL(/\/dashboard\/candidat$/)

  // Paiement refusé tant que l'adresse n'est pas confirmée, avec l'accès à la correction.
  await visit(page, '/dashboard/candidat/offre')
  await expect(page.getByRole('button', { name: /^Payer/ })).toBeDisabled()
  await page.getByRole('main').getByRole('link', { name: 'La corriger' }).last().click()
  await expect(page).toHaveURL(/\/dashboard\/candidat\/profile#adresse-e-mail$/)

  await visit(page, await harness.linkPath(right, '/auth/verify-email/'))
  await expect(page.getByText('Votre nouvelle adresse e-mail est confirmée.')).toBeVisible()
  await expect(page.getByRole('status', { name: 'Confirmez votre adresse e-mail' })).toHaveCount(0)

  // Le lien parti à la mauvaise adresse ne sert plus à rien.
  await visit(page, oldLink)
  await expect(page.getByText(/lien de confirmation est invalide ou a expiré/)).toBeVisible()

  await page.route('https://checkout.stripe.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Page Stripe simulée</h1>' })
  )
  await visit(page, '/dashboard/candidat/offre')
  await page.getByRole('checkbox', { name: /conditions générales de vente/ }).check()
  await page.getByRole('checkbox', { name: /rétractation/ }).check()
  await page.getByRole('button', { name: /^Payer/ }).click()
  await page.waitForURL('https://checkout.stripe.test/pay/*')
})

test('lien ouvert avant la fin de l’onboarding : la confirmation s’affiche', async ({
  page,
  harness,
}) => {
  const email = uniqueEmail('direct')
  await signUp(page, email)
  await visit(page, await harness.linkPath(email, '/auth/verify-email/'))
  await expect(page).toHaveURL(ONBOARDING)
  await expect(page.getByText('Votre adresse e-mail est confirmée.')).toBeVisible()
})

test.describe('à 320 px', () => {
  test.use(phone(320))

  test('bandeau, modale et écran de paiement tiennent dans l’écran', async ({
    page,
    harness,
    loginAs,
  }) => {
    await signUp(page, uniqueEmail('adresse-assez-longue-pour-deborder'))
    expect(await pageWidth(page)).toBe(320)
    await page.getByRole('button', { name: 'La corriger' }).tap()
    const dialog = page.getByRole('dialog', { name: 'Corriger mon adresse e-mail' })
    await expect(dialog.getByRole('button', { name: 'Fermer' })).toBeInViewport({ ratio: 1 })
    await expect(
      dialog.getByRole('button', { name: 'Envoyer le lien de confirmation' })
    ).toBeVisible()
    expect(await pageWidth(page)).toBe(320)

    const { candidate } = await harness.scenario('b2c-candidate', { emailVerified: false })
    await loginAs(candidate, '/dashboard/candidat/offre')
    await expect(page.getByRole('link', { name: 'La corriger' })).toHaveCount(2)
    expect(await pageWidth(page)).toBe(320)
  })
})
