import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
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
    await page.getByRole('button', { name: 'Créer « Analyse budgétaire »' }).click()
    // La liste d'options reste ouverte après « Créer » (et rend le reste inerte) : on la referme.
    await combobox.press('Escape')
    await modal.getByRole('button', { name: '4', exact: true }).click()
    await modal.getByRole('button', { name: 'Ajouter', exact: true }).click()

    await expect(page.getByText('Analyse budgétaire')).toBeVisible()
    await expect(page.getByText('4/5')).toBeVisible()
  })
})
