import { expect, test } from '../../fixtures.js'
import { expectFlash } from '../../pages/flash.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { uniqueEmail } from '../../support/data.js'
import type { Locator, Page } from '@playwright/test'

const PROFILE = '/dashboard/candidat/profile'

/** `DatePicker` (react-datepicker) : saisie au clavier puis fermeture du calendrier. */
async function fillMonth(page: Page, label: string, value: string) {
  await field(page, label).fill(value)
  await field(page, label).press('Escape')
}

/** Largeur réelle du document : au-delà de l'écran, la page défile de côté. */
function pageWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth)
}

/** Contraste WCAG entre la couleur d'un texte et le premier fond opaque derrière lui. */
function contrastRatio(text: Locator) {
  return text.evaluate((element) => {
    const channels = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number)
    const luminance = (color: string) => {
      const [r, g, b] = channels(color)
        .slice(0, 3)
        .map((value) => value / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const backgroundBehind = (node: Element | null): string => {
      if (!node) return 'rgb(255, 255, 255)'
      const color = getComputedStyle(node).backgroundColor
      return (channels(color)[3] ?? 1) === 1 ? color : backgroundBehind(node.parentElement)
    }
    const [dark, light] = [getComputedStyle(element).color, backgroundBehind(element)]
      .map(luminance)
      .sort((a, b) => a - b)
    return (light + 0.05) / (dark + 0.05)
  })
}

async function openProfile(
  page: Page,
  harness: import('../../support/harness_client.js').HarnessClient,
  loginAs: (account: { email: string }, redirect?: string) => Promise<void>,
  params: Record<string, unknown> = {}
) {
  const { candidate } = await harness.scenario('b2b-candidate', params)
  await loginAs(candidate, PROFILE)
  await expect(page).toHaveURL(PROFILE)
}

test.describe('profil du candidat', () => {
  test('il met à jour son identité', async ({ page, harness, loginAs }) => {
    await openProfile(page, harness, loginAs)
    const identity = page.getByRole('form', { name: 'Modifier mon identité' })
    await field(identity, 'Poste actuel').fill('Gestionnaire de paie')
    await field(identity, 'Poste visé').fill('Responsable RH')
    await identity.getByRole('button', { name: 'Enregistrer mon identité' }).click()

    await expect(page.getByText('Objectif Responsable RH')).toBeVisible()
    await visit(page, PROFILE)
    await expect(field(identity, 'Poste visé')).toHaveValue('Responsable RH')
  })

  test('il modifie puis supprime une expérience', async ({ page, harness, loginAs }) => {
    await openProfile(page, harness, loginAs, { withHistory: true })
    await expect(page.getByText('Assistante comptable')).toBeVisible()

    await page.getByTitle('Modifier').first().click()
    await field(page, 'Poste').fill('Comptable confirmée')
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click()
    await expect(page.getByText('Comptable confirmée')).toBeVisible()

    await page.getByTitle('Supprimer').first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.getByText('Aucune expérience renseignée.')).toBeVisible()
  })

  test('il ajoute une deuxième expérience', async ({ page, harness, loginAs }) => {
    await openProfile(page, harness, loginAs, { withHistory: true })
    await page.getByRole('button', { name: 'Ajouter une expérience' }).click()
    await field(page, 'Poste').fill('Contrôleuse de gestion')
    await field(page, 'Entreprise').fill('Groupe Atlas')
    await fillMonth(page, 'Date de début', '03/2022')
    await page.getByRole('checkbox', { name: 'Poste actuel' }).check()
    await page.getByRole('button', { name: /^Ajouter l.expérience$/ }).click()

    await expect(page.getByText('Contrôleuse de gestion')).toBeVisible()
    await expect(page.getByText('Assistante comptable')).toBeVisible()
  })

  test('il supprime une formation', async ({ page, harness, loginAs }) => {
    await openProfile(page, harness, loginAs, { withHistory: true })
    await expect(page.getByText('BTS Comptabilité')).toBeVisible()
    // Les boutons Supprimer : expérience d'abord, formation ensuite.
    await page.getByTitle('Supprimer').last().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.getByText('Aucune formation renseignée.')).toBeVisible()
  })

  // Non-régression : sur un profil vide, le formulaire d'ajout n'était pas rendu.
  test('il saisit sa première expérience sur un profil vide', async ({
    page,
    harness,
    loginAs,
  }) => {
    await openProfile(page, harness, loginAs)
    await page.getByRole('button', { name: 'Ajouter une expérience' }).click()
    await field(page, 'Poste').fill('Assistante comptable')
    await field(page, 'Entreprise').fill('Cabinet Durand')
    await fillMonth(page, 'Date de début', '03/2019')
    await page.getByRole('checkbox', { name: 'Poste actuel' }).check()
    await page.getByRole('button', { name: /^Ajouter l.expérience$/ }).click()

    await expect(page.getByText('Assistante comptable')).toBeVisible()
    await expect(page.getByText('Aucune expérience renseignée.')).toBeHidden()
  })

  test('il saisit sa première formation sur un profil vide', async ({ page, harness, loginAs }) => {
    await openProfile(page, harness, loginAs)
    await page.getByRole('button', { name: 'Ajouter une formation' }).click()
    await field(page, 'Diplôme').fill('BTS Comptabilité')
    await field(page, 'Ecole').fill('Lycée Jean Moulin')
    await fillMonth(page, 'Date de début', '09/2015')
    await fillMonth(page, 'Date de fin', '06/2017')
    await page.getByRole('button', { name: /^Ajouter la formation/ }).click()

    await expect(page.getByText('BTS Comptabilité')).toBeVisible()
    await expect(page.getByText('Aucune formation renseignée.')).toBeHidden()
  })

  test('il ajoute une compétence créée à la volée', async ({ page, harness, loginAs }) => {
    await openProfile(page, harness, loginAs)
    await page.getByRole('button', { name: 'Ajouter', exact: true }).first().click()
    const combobox = page.getByRole('combobox', { name: /Compétence/ })
    const modal = page.locator('form').filter({ has: combobox })
    await combobox.fill('Analyse budgétaire')
    await page.getByRole('option', { name: 'Créer « Analyse budgétaire »' }).click()
    await modal.getByRole('button', { name: '4', exact: true }).click()
    await modal.getByRole('button', { name: 'Ajouter', exact: true }).click()

    await expect(page.getByText('Analyse budgétaire')).toBeVisible()
    await expect(page.getByText('4/5')).toBeVisible()
  })

  // Mise en page réelle : jsdom ne la calcule pas, d'où des tests E2E.
  for (const width of [390, 320]) {
    test(`mobile ${width} px : le profil rempli et ses formulaires tiennent dans l’écran`, async ({
      page,
      harness,
      loginAs,
    }) => {
      await page.setViewportSize({ width, height: 844 })
      const { candidate } = await harness.scenario('b2b-long-profile')
      await loginAs(candidate, PROFILE)
      const name = page.getByRole('heading', { level: 1, name: candidate.name! })
      await expect(name).toBeVisible()
      expect(await pageWidth(page)).toBe(width)
      // Le bandeau est en `overflow-hidden` : un nom trop large y serait coupé sans défilement.
      expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)

      // Édition : « Enregistrer les modifications », le plus long des boutons de formulaire.
      await page.getByTitle('Modifier').first().click()
      await page.getByRole('button', { name: 'Ajouter une expérience' }).click()
      await page.getByRole('button', { name: 'Ajouter une formation' }).click()
      await expect(page.getByRole('button', { name: 'Annuler' })).toHaveCount(3)
      expect(await pageWidth(page)).toBe(width)

      await page.getByRole('button', { name: 'Ajouter', exact: true }).first().click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('combobox', { name: /Compétence/ }).fill('Analyse budgétaire')
      await page.getByRole('option', { name: 'Créer « Analyse budgétaire »' }).click()
      await expect(dialog.getByRole('button', { name: 'Ajouter', exact: true })).toBeInViewport({
        ratio: 1,
      })
      expect(await pageWidth(page)).toBe(width)
    })

    test(`mobile ${width} px : la fiche profil vue par le conseiller tient dans l’écran`, async ({
      page,
      harness,
      loginAs,
    }) => {
      await page.setViewportSize({ width, height: 844 })
      const { advisor, candidate } = await harness.scenario('b2b-long-profile')
      await loginAs(advisor, `/dashboard/conseiller/employees/${candidate.employeeId}/profile`)
      await expect(page.getByRole('heading', { level: 1, name: candidate.name! })).toBeVisible()
      expect(await pageWidth(page)).toBe(width)
    })
  }

  // Non-régression : la couleur globale des titres l'emportait sur le blanc hérité du bandeau.
  test('son nom est lisible sur le bandeau sombre (contraste AA)', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2b-candidate')
    await loginAs(candidate, PROFILE)
    const name = page.getByRole('heading', { level: 1, name: candidate.name! })
    await expect(name).toHaveCSS('color', 'rgb(255, 255, 255)')
    expect(await contrastRatio(name)).toBeGreaterThanOrEqual(4.5)
  })

  test('un particulier corrige son adresse depuis le bandeau, puis la confirme par le lien', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2c-candidate', { emailVerified: false })
    await loginAs(candidate, '/dashboard/candidat')
    await page.getByRole('link', { name: 'Modifier mon adresse' }).click()
    await expect(page).toHaveURL(`${PROFILE}#adresse-e-mail`)
    const form = page.getByRole('form', { name: 'Changer mon adresse e-mail' })
    await expect(form).toBeInViewport()

    // Première demande, annulée : l'adresse actuelle est conservée.
    await field(form, 'Nouvelle adresse e-mail').fill(uniqueEmail('abandon'))
    await field(form, 'Mot de passe actuel').fill('pas-le-bon')
    await form.getByRole('button', { name: 'Envoyer le lien de confirmation' }).click()
    await expect(form.getByText('Le mot de passe actuel est incorrect.')).toBeVisible()
    await field(form, 'Mot de passe actuel').fill(candidate.password)
    await form.getByRole('button', { name: 'Envoyer le lien de confirmation' }).click()
    await expectFlash(page, /Un lien de confirmation a été envoyé/)
    await page.getByRole('button', { name: 'Annuler la demande' }).click()
    await expectFlash(page, 'Demande de changement d’adresse annulée')

    // Seconde demande : le clic remplace l'adresse et la vérifie.
    const newEmail = uniqueEmail('corrigee')
    await field(form, 'Nouvelle adresse e-mail').fill(newEmail)
    await field(form, 'Mot de passe actuel').fill(candidate.password)
    await form.getByRole('button', { name: 'Envoyer le lien de confirmation' }).click()
    await expect(
      page.getByRole('status').filter({ hasText: 'Confirmation en attente' })
    ).toContainText(newEmail)
    // L'adresse actuelle est prévenue de chaque demande.
    const mails = await harness.mails(candidate.email)
    const notices = mails.filter(
      ({ subject }) => subject === 'Demande de changement de votre adresse e-mail'
    )
    expect(notices).toHaveLength(2)
    await visit(page, await harness.linkPath(newEmail, '/auth/verify-email/'))
    await expectFlash(page, 'Votre nouvelle adresse e-mail est confirmée.')
    await expect(page.getByText('Confirmez votre adresse e-mail')).toBeHidden()

    await visit(page, PROFILE)
    await expect(page.getByRole('link', { name: newEmail })).toBeVisible()
  })
})
