import { expect, test } from '../../fixtures.js'
import { expectFlash } from '../../pages/flash.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import {
  AA_TEXT_CONTRAST,
  contrastRatio,
  expectUsableWithoutHover,
  pageWidth,
  phone,
  textOverlaps,
} from '../../pages/readability.js'
import { uniqueEmail } from '../../support/data.js'
import type { Page } from '@playwright/test'

const PROFILE = '/dashboard/candidat/profile'

/** `DatePicker` (react-datepicker) : saisie au clavier puis fermeture du calendrier. */
async function fillMonth(page: Page, label: string, value: string) {
  await field(page, label).fill(value)
  await field(page, label).press('Escape')
}

async function openProfile(
  page: Page,
  harness: import('../../support/harness_client.js').HarnessClient,
  loginAs: (account: { email: string }, redirect?: string) => Promise<void>,
  params: Record<string, unknown> = {},
  scenario: 'b2b-candidate' | 'b2b-long-profile' = 'b2b-candidate'
) {
  const { candidate } = await harness.scenario(scenario, params)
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
    expect(await contrastRatio(name)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
  })

  // Non-régression : corail foncé (`accent`) sur le bandeau sombre, environ 3:1.
  test('son initiale et son objectif sont lisibles sur le bandeau sombre (contraste AA)', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2b-long-profile')
    await loginAs(candidate, PROFILE)
    // Pastille voisine du nom : l'initiale seule peut aussi être celle d'un autre compte.
    const initial = page
      .getByRole('heading', { name: candidate.name! })
      .locator('xpath=../preceding-sibling::div')
    await expect(initial).toHaveText(candidate.name![0])
    const texts = [initial, page.getByText('Objectif Directrice du développement international')]
    for (const text of texts) {
      await expect(text).toHaveCSS('color', 'rgb(255, 138, 110)')
      expect(await contrastRatio(text)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
    }
  })

  // Non-régression : « Modifier » et « Supprimer » n'apparaissaient qu'au survol.
  for (const width of [390, 320]) {
    test.describe(`au doigt, ${width} px`, () => {
      test.use(phone(width))

      test('modifier et supprimer se voient et se touchent sans survol', async ({
        page,
        harness,
        loginAs,
      }) => {
        await openProfile(page, harness, loginAs, {}, 'b2b-long-profile')
        const entries = ['Électromécanicienne-automaticienne', 'Licence professionnelle']
        for (const entry of entries) {
          const item = page.getByRole('listitem').filter({ hasText: entry })
          for (const action of ['Modifier', 'Supprimer']) {
            const button = item.getByRole('button', { name: new RegExp(`^${action} .*${entry}`) })
            await expectUsableWithoutHover(button)
            expect(await textOverlaps(item.getByRole('heading'), button)).toBe(false)
          }
        }
        expect(await pageWidth(page)).toBe(width)

        await page.getByRole('button', { name: /^Supprimer .*Licence professionnelle/ }).tap()
        await page.getByRole('dialog').getByRole('button', { name: 'Annuler' }).tap()
        await page.getByRole('button', { name: /^Modifier .*Électromécanicienne/ }).tap()
        await expect(
          page.getByRole('button', { name: 'Enregistrer les modifications' })
        ).toBeVisible()
      })
    })
  }

  test('au clavier, modifier est visible au focus et s’active par Entrée', async ({
    page,
    harness,
    loginAs,
  }) => {
    await openProfile(page, harness, loginAs, { withHistory: true })
    await page.getByRole('button', { name: 'Ajouter une expérience' }).focus()
    await page.keyboard.press('Tab')
    const edit = page.getByRole('button', { name: /^Modifier .*Assistante comptable/ })
    await expect(edit).toBeFocused()
    await expectUsableWithoutHover(edit)
    await expect(edit).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Enregistrer les modifications' })).toBeVisible()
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
