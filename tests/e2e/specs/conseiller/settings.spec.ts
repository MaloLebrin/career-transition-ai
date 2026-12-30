import { expect, test } from '../../fixtures.js'
import { expectFlash } from '../../pages/flash.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'
import type { E2eAccount } from '../../support/harness_client.js'
import { uniqueEmail, uniqueSuffix } from '../../support/data.js'
import type { Page } from '@playwright/test'

const SETTINGS = '/dashboard/conseiller/settings'

function profileForm(page: Page) {
  return page.locator('form').filter({
    has: page.getByRole('button', { name: 'Mettre à jour mon profil' }),
  })
}

test.describe('réglages du conseiller', () => {
  test('il renomme son profil', async ({ page, harness, loginAs }) => {
    const { advisor } = await harness.scenario('advisor')
    await loginAs(advisor, SETTINGS)

    const form = profileForm(page)
    await field(form, 'Nom complet').fill('Camille Durand')
    await form.getByRole('button', { name: 'Mettre à jour mon profil' }).click()
    await expectFlash(page, 'Profil mis à jour.')
    await visit(page, SETTINGS)
    await expect(field(profileForm(page), 'Nom complet')).toHaveValue('Camille Durand')
  })

  test('adresse déjà prise : erreur sous le champ, sans message de succès', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor } = await harness.scenario('advisor')
    const { advisor: other } = await harness.scenario('advisor')
    await loginAs(advisor, SETTINGS)
    const form = profileForm(page)
    const save = form.getByRole('button', { name: 'Mettre à jour mon profil' })
    const success = page.getByText('Action effectuée avec succès !')

    // Un premier envoi réussi : son message ne doit pas survivre au refus du suivant.
    await save.click()
    await expect(success).toBeVisible()
    await field(form, 'Nom complet').fill('Nom Refusé')
    await field(form, 'Email professionnel').fill(other.email)
    await field(form, 'Mot de passe actuel').fill(advisor.password)
    await save.click()

    await expect(form.getByText('Cette adresse e-mail est déjà utilisée')).toBeVisible()
    // Lecture immédiate : le message disparaît seul au bout de 3 s.
    expect(await success.count()).toBe(0)
    await expect(field(form, 'Email professionnel')).toHaveValue(other.email)
    await expect(field(form, 'Mot de passe actuel')).toHaveValue('')

    // Refus entier : le nom n'est pas enregistré non plus.
    await visit(page, SETTINGS)
    await expect(field(profileForm(page), 'Nom complet')).not.toHaveValue('Nom Refusé')
    await expect(field(profileForm(page), 'Email professionnel')).toHaveValue(advisor.email)
  })

  // Mise en page réelle : jsdom ne la calcule pas, d'où un test E2E.
  for (const width of [390, 320]) {
    test(`mobile ${width} px : les messages du profil tiennent dans l’écran`, async ({
      page,
      harness,
      loginAs,
    }) => {
      await page.setViewportSize({ width, height: 844 })
      // Adresse longue toujours : tirée au hasard, elle n'élargissait la page qu'une fois sur N.
      const { advisor } = await harness.scenario('advisor', { longEmail: true })
      await loginAs(advisor, SETTINGS)
      const form = profileForm(page)
      const save = form.getByRole('button', { name: 'Mettre à jour mon profil' })
      const success = page.getByText('Action effectuée avec succès !')
      const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth)

      await save.click()
      await expect(success).toBeVisible()
      expect(await pageWidth()).toBe(width)

      // Adresse longue : l'avis « Confirmation en attente » la coupe au lieu d'élargir la page.
      await field(form, 'Email professionnel').fill(
        uniqueEmail('adresseparticulierementlonguesurmobile')
      )
      await field(form, 'Mot de passe actuel').fill(advisor.password)
      await save.click()
      await expect(
        page.getByRole('status').filter({ hasText: 'Confirmation en attente' })
      ).toBeVisible()
      expect(await pageWidth()).toBe(width)
    })
  }

  test('changement d’e-mail : en attente, annulable, puis confirmé par le lien', async ({
    page,
    harness,
    loginAs,
    signOutBrowser,
  }) => {
    const { advisor } = await harness.scenario('advisor')
    await loginAs(advisor, SETTINGS)
    const form = profileForm(page)

    // Première demande, annulée : l'adresse actuelle est conservée.
    await field(form, 'Email professionnel').fill(uniqueEmail('abandon'))
    await field(form, 'Mot de passe actuel').fill('pas-le-bon')
    await form.getByRole('button', { name: 'Mettre à jour mon profil' }).click()
    await expect(form.getByText('Le mot de passe actuel est incorrect.')).toBeVisible()
    await field(form, 'Mot de passe actuel').fill(advisor.password)
    await form.getByRole('button', { name: 'Mettre à jour mon profil' }).click()
    await expectFlash(page, /Un lien de confirmation a été envoyé/)
    await expect(
      page.getByRole('status').filter({ hasText: 'Confirmation en attente' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Annuler la demande' }).click()
    await expectFlash(page, 'Demande de changement d’adresse annulée')

    // Seconde demande, confirmée depuis la nouvelle boîte.
    const newEmail = uniqueEmail('nouvelle')
    await field(profileForm(page), 'Email professionnel').fill(newEmail)
    await field(profileForm(page), 'Mot de passe actuel').fill(advisor.password)
    await profileForm(page).getByRole('button', { name: 'Mettre à jour mon profil' }).click()
    await expectFlash(page, /Un lien de confirmation a été envoyé/)
    await visit(page, await harness.linkPath(newEmail, '/auth/verify-email/'))
    await expectFlash(page, 'Votre nouvelle adresse e-mail est confirmée.')

    // L'ancienne adresse ne connecte plus, la nouvelle oui.
    await signOutBrowser()
    const login = new LoginPage(page)
    await login.login({ email: advisor.email, password: advisor.password })
    await expect(page).toHaveURL(/\/auth\/login/)
    await login.login({ email: newEmail, password: advisor.password })
    await expect(page).toHaveURL(/\/dashboard\/conseiller$/)
  })

  test('changer de mot de passe annule le changement d’e-mail en attente', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor } = await harness.scenario('advisor')
    await loginAs(advisor, SETTINGS)
    const newEmail = uniqueEmail('en-attente')
    const pending = page.getByRole('status').filter({ hasText: 'Confirmation en attente' })
    await field(profileForm(page), 'Email professionnel').fill(newEmail)
    await field(profileForm(page), 'Mot de passe actuel').fill(advisor.password)
    await profileForm(page).getByRole('button', { name: 'Mettre à jour mon profil' }).click()
    await expect(pending).toBeVisible()

    const form = page.getByRole('form', { name: 'Changer mon mot de passe' })
    await field(form, 'Mot de passe actuel').fill(advisor.password)
    await field(form, 'Nouveau mot de passe').fill('nouveau-secret-2026')
    await field(form, 'Confirmer le nouveau mot de passe').fill('nouveau-secret-2026')
    await form.getByRole('button', { name: 'Changer mon mot de passe' }).click()
    await expectFlash(page, 'Mot de passe modifié.')
    await expect(pending).toBeHidden()

    await visit(page, await harness.linkPath(newEmail, '/auth/verify-email/'))
    await expectFlash(page, /lien.*(invalide|expiré)/i)
    await visit(page, SETTINGS)
    await expect(field(profileForm(page), 'Email professionnel')).toHaveValue(advisor.email)
  })

  test('slug de cabinet déjà pris : erreur sous le champ, saisie conservée (#223)', async ({
    page,
    harness,
    loginAs,
    signOutBrowser,
  }) => {
    const slug = `slug-pris-${uniqueSuffix()}`
    const saveSlug = async (admin: E2eAccount) => {
      await loginAs(admin, SETTINGS)
      await field(page, 'Slug URL').fill(slug)
      await page.getByRole('button', { name: 'Mettre à jour les infos' }).click()
    }
    const first = await harness.scenario('one-per-role')
    await saveSlug(first.admin)
    await expectFlash(page, 'Cabinet mis à jour.')

    await signOutBrowser()
    const second = await harness.scenario('one-per-role')
    await saveSlug(second.admin)

    await expect(
      page.getByText('Ce slug est déjà utilisé par une autre organisation.').first()
    ).toBeVisible()
    await expect(field(page, 'Slug URL')).toHaveValue(slug)
    await expect(field(page, 'Slug URL')).toHaveAttribute('aria-invalid', 'true')
  })

  test('renommer le cabinet conserve son slug, même vidé dans le formulaire (#272)', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { admin } = await harness.scenario('one-per-role')
    await loginAs(admin, SETTINGS)
    const slug = await field(page, 'Slug URL').inputValue()
    const name = `Cabinet Élan ${uniqueSuffix()}`

    await field(page, 'Nom du Cabinet').fill(name)
    await field(page, 'Slug URL').fill('')
    await page.getByRole('button', { name: 'Mettre à jour les infos' }).click()

    await expectFlash(page, 'Cabinet mis à jour.')
    await expect(field(page, 'Slug URL')).toHaveValue(slug)
    await expect(field(page, 'Nom du Cabinet')).toHaveValue(name)
  })

  test('changement de mot de passe', async ({ page, harness, loginAs, signOutBrowser }) => {
    const { advisor } = await harness.scenario('advisor')
    await loginAs(advisor, SETTINGS)
    const form = page.getByRole('form', { name: 'Changer mon mot de passe' })

    await field(form, 'Mot de passe actuel').fill('pas-le-bon')
    await field(form, 'Nouveau mot de passe').fill('nouveau-secret-2026')
    await field(form, 'Confirmer le nouveau mot de passe').fill('nouveau-secret-2026')
    await form.getByRole('button', { name: 'Changer mon mot de passe' }).click()
    await expect(page.getByText('Le mot de passe actuel est incorrect.').first()).toBeVisible()

    await field(form, 'Mot de passe actuel').fill(advisor.password)
    await field(form, 'Nouveau mot de passe').fill('nouveau-secret-2026')
    await field(form, 'Confirmer le nouveau mot de passe').fill('nouveau-secret-2026')
    await form.getByRole('button', { name: 'Changer mon mot de passe' }).click()
    await expectFlash(page, 'Mot de passe modifié.')
    expect(await harness.mails(advisor.email)).not.toEqual([])

    await signOutBrowser()
    await new LoginPage(page).login({ email: advisor.email, password: 'nouveau-secret-2026' })
    await expect(page).toHaveURL(/\/dashboard\/conseiller$/)
  })
})
