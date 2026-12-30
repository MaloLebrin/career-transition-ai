import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'
import { expectUsableWithoutHover, phone } from '../../pages/readability.js'

test.describe('onboarding d’un candidat invité', () => {
  test('du lien reçu par e-mail jusqu’à l’espace candidat', async ({ page, harness }) => {
    const { candidate } = await harness.scenario('b2b-invited')

    const invitation = await harness.lastMail(candidate.email)
    const link = invitation?.links.find((url) => url.includes('/onboarding/'))
    expect(link, 'lien d’onboarding dans l’e-mail d’invitation').toBeDefined()

    // 1. Mot de passe
    await visit(page, new URL(link!).pathname)
    await expect(page.getByRole('heading', { name: `Bienvenue, ${candidate.name}` })).toBeVisible()
    await field(page, 'Mot de passe').fill('mon-secret-2026')
    await field(page, 'Confirmer le mot de passe').fill('mon-secret-2026')
    await page
      .getByRole('button', { name: 'Créer mon mot de passe et accéder à mon espace' })
      .click()

    // 2. Assistant : tant qu'il n'est pas terminé, l'espace renvoie vers lui.
    await expect(page).toHaveURL(/\/dashboard\/candidat\/onboarding$/)
    await page.goto('/dashboard/candidat/profile')
    await expect(page).toHaveURL(/\/dashboard\/candidat\/onboarding$/)

    await page.getByRole('button', { name: 'Compléter mon Profil' }).click()
    await page.getByRole('button', { name: 'Saisir manuellement (Plus long)' }).click()
    await field(page, 'Poste actuel').fill('Comptable')
    await field(page, 'Cible professionnelle').fill('Contrôleuse de gestion')
    await page.getByRole('button', { name: 'Sauvegarder' }).click()

    // 3. Espace candidat ouvert, profil enregistré.
    await expect(page).toHaveURL(/\/dashboard\/candidat$/)
    await visit(page, '/dashboard/candidat/profile')
    await expect(page.getByText('Objectif Contrôleuse de gestion')).toBeVisible()
  })

  test('le lien ne sert qu’une fois', async ({ page, harness, signOutBrowser }) => {
    const { candidate } = await harness.scenario('b2b-invited')
    const path = await harness.linkPath(candidate.email, '/onboarding/')

    await visit(page, path)
    await field(page, 'Mot de passe').fill('mon-secret-2026')
    await field(page, 'Confirmer le mot de passe').fill('mon-secret-2026')
    await page
      .getByRole('button', { name: 'Créer mon mot de passe et accéder à mon espace' })
      .click()
    await expect(page).toHaveURL(/\/dashboard\/candidat/)

    await signOutBrowser()
    await visit(page, path)
    await expect(page.getByRole('heading', { name: /lien/i })).toBeVisible()

    // Le mot de passe choisi, lui, ouvre bien la session.
    await new LoginPage(page).login({ email: candidate.email, password: 'mon-secret-2026' })
    await expect(page).toHaveURL(/\/dashboard\/candidat/)
  })

  test('les deux mots de passe doivent correspondre', async ({ page, harness }) => {
    const { candidate } = await harness.scenario('b2b-invited')
    await visit(page, await harness.linkPath(candidate.email, '/onboarding/'))
    await field(page, 'Mot de passe').fill('mon-secret-2026')
    await field(page, 'Confirmer le mot de passe').fill('autre-secret-2026')
    await page
      .getByRole('button', { name: 'Créer mon mot de passe et accéder à mon espace' })
      .click()

    await expect(field(page, 'Confirmer le mot de passe')).toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL(/\/onboarding\//)
  })

  // Non-régression #226 : l'échec d'import était muet, une ligne sans date disparaissait.
  test('CV illisible puis saisie à la main, date manquante signalée et corrigée', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2b-candidate', { onboarded: false })
    await loginAs(candidate, '/dashboard/candidat/onboarding')
    await page.getByRole('button', { name: 'Compléter mon Profil' }).click()

    // Aucun fournisseur d'IA en E2E : la lecture échoue.
    await page.locator('input[type="file"]').setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4'),
    })
    await expect(page.getByRole('alert')).toContainText('Nous n’avons pas pu lire « cv.pdf »')

    await page.getByRole('button', { name: 'Saisir manuellement (Plus long)' }).click()
    await page.getByRole('button', { name: 'Expériences & Études' }).click()
    await page.getByRole('button', { name: 'Ajouter une expérience' }).click()
    await field(page, 'Intitulé').fill('Analyste')
    await field(page, 'Entreprise').fill('Nordis')
    await page.getByRole('button', { name: 'Sauvegarder' }).click()

    const summary = page.getByRole('alert', { name: /Un champ est à corriger/ })
    await expect(summary).toBeVisible()
    await expect(page).toHaveURL(/\/dashboard\/candidat\/onboarding$/)
    await summary.getByRole('button', { name: /Analyste, Nordis/ }).click()

    const start = field(page, 'Début')
    await expect(start).toBeFocused()
    await expect(start).toHaveAttribute('aria-invalid', 'true')
    await start.fill('03/2019')
    await expect(summary).toBeHidden()
    await page.getByRole('button', { name: 'Sauvegarder' }).click()

    await expect(page).toHaveURL(/\/dashboard\/candidat$/)
    await visit(page, '/dashboard/candidat/profile')
    await expect(page.getByText('Nordis')).toBeVisible()
  })

  // Non-régression #214 : pas de licence libre, donc pas d'activation, mais rien n'est perdu.
  test('cabinet sans licence libre : motif affiché, saisie retrouvée au rechargement', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('cabinet-full')
    await loginAs(candidate, '/dashboard/candidat/onboarding')
    await page.getByRole('button', { name: 'Compléter mon Profil' }).click()
    await page.getByRole('button', { name: 'Saisir manuellement (Plus long)' }).click()
    await field(page, 'Poste actuel').fill('Comptable')
    await page.getByRole('button', { name: 'Compétences', exact: true }).click()
    await page.getByRole('button', { name: '+ Ajouter une compétence' }).click()
    await field(page, 'Nom de la compétence').fill('Analyse budgétaire')
    await page.getByRole('button', { name: 'Ajouter au profil' }).click()
    await page.getByRole('button', { name: 'Sauvegarder' }).click()

    const refusal = page.getByRole('main').getByRole('alert')
    await expect(refusal).toContainText('Contactez votre conseiller')
    await expect(page).toHaveURL(/\/dashboard\/candidat\/onboarding$/)
    await expect(page.getByText('Analyse budgétaire')).toBeVisible()

    await visit(page, '/dashboard/candidat/onboarding')
    await page.getByRole('button', { name: 'Compléter mon Profil' }).click()
    await page.getByRole('button', { name: 'Saisir manuellement (Plus long)' }).click()
    await expect(field(page, 'Poste actuel')).toHaveValue('Comptable')
    await page.getByRole('button', { name: 'Compétences', exact: true }).click()
    await expect(page.getByText('Analyse budgétaire')).toBeVisible()
  })

  // Non-régression : le retrait d'une compétence n'apparaissait qu'au survol.
  test.describe('au doigt', () => {
    test.use(phone(390))

    test('retirer une compétence se voit et se touche sans survol', async ({
      page,
      harness,
      loginAs,
    }) => {
      const { candidate } = await harness.scenario('b2b-candidate', { onboarded: false })
      await loginAs(candidate, '/dashboard/candidat/onboarding')
      await page.getByRole('button', { name: 'Compléter mon Profil' }).tap()
      await page.getByRole('button', { name: 'Saisir manuellement (Plus long)' }).tap()
      await page.getByRole('button', { name: 'Compétences', exact: true }).tap()
      await page.getByRole('button', { name: '+ Ajouter une compétence' }).tap()
      await field(page, 'Nom de la compétence').fill('Analyse budgétaire')
      await page.getByRole('button', { name: 'Ajouter au profil' }).tap()

      const remove = page.getByRole('button', { name: 'Retirer Analyse budgétaire' })
      await expectUsableWithoutHover(remove)
      await remove.tap()
      await expect(page.getByText('Identifiez vos forces professionnelles')).toBeVisible()
    })
  })
})
