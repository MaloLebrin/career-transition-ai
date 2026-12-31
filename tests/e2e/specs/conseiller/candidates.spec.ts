import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { expectFlash } from '../../pages/flash.js'
import { visit } from '../../pages/hydration.js'
import { uniqueEmail } from '../../support/data.js'
import type { Page } from '@playwright/test'

const LIST = '/dashboard/conseiller/employees'

async function invite(page: Page, values: { name: string; email: string }) {
  await page.getByRole('button', { name: '+ Nouveau candidat' }).click()
  await expect(page.getByRole('heading', { name: 'Inviter un talent' })).toBeVisible()
  await field(page, 'Nom complet').fill(values.name)
  await field(page, 'Email professionnel').fill(values.email)
  await page.getByRole('button', { name: "Envoyer l'invitation" }).click()
}

function rows(page: Page) {
  return page.getByRole('row').filter({ has: page.getByRole('cell') })
}

test.describe('candidats du conseiller', () => {
  test('l’accueil présente le tableau de bord et ses compteurs', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor } = await harness.scenario('advisor-with-candidates', { count: 3 })
    await loginAs(advisor, '/dashboard/conseiller')

    await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible()
    for (const counter of ['Actifs', "En attente d'onboarding", 'Prochains RDV']) {
      await expect(page.getByText(counter, { exact: true })).toBeVisible()
    }
    // Carte de « Vue des accompagnements » (la barre latérale liste aussi le nom).
    const card = page.getByRole('link', { name: /Zoé Lambert/ }).filter({ hasText: 'étapes' })
    await expect(card).toBeVisible()
    await expect(card).toContainText('Aucun RDV planifié')
  })

  test('recherche par nom ou e-mail, filtre de statut et pagination', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor, zoeEmail } = await harness.scenario('advisor-with-candidates', { count: 30 })
    await loginAs(advisor, LIST)

    await expect(page.getByRole('heading', { name: 'Candidats (30)' })).toBeVisible()
    await expect(rows(page)).toHaveCount(25)
    const pagination = page.getByRole('navigation', { name: 'Pagination' })
    await expect(pagination).toContainText('Page 1 / 2')
    await pagination.getByRole('button', { name: 'Suivant' }).click()
    await expect(pagination).toContainText('Page 2 / 2')
    await expect(rows(page)).toHaveCount(5)

    const search = page.getByPlaceholder('Rechercher par nom ou email…')
    await search.fill('Zoé')
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).first()).toContainText('Zoé Lambert')

    await search.fill(zoeEmail)
    await expect(rows(page)).toHaveCount(1)

    await search.fill('')
    await page.getByLabel('Filtrer par statut').selectOption('archived')
    await expect(
      page.getByText('Aucun candidat ne correspond à vos critères de recherche.')
    ).toBeVisible()
  })

  test('une invitation crée la fiche et le candidat active son compte', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { advisor } = await harness.scenario('advisor-with-candidates', { count: 0 })
    const email = uniqueEmail('invite')
    await loginAs(advisor, LIST)

    await invite(page, { name: 'Nina Garnier', email })
    await expectFlash(page, 'Candidat ajouté. Un lien d’activation a été envoyé par email.')
    await expect(rows(page).filter({ hasText: 'Nina Garnier' })).toBeVisible()
    await expect(rows(page).filter({ hasText: 'Nina Garnier' })).toContainText('En attente')

    // Le candidat, dans son propre navigateur, active son compte depuis l'e-mail.
    const candidate = otherBrowser.page
    await visit(candidate, await harness.linkPath(email, '/onboarding/'))
    await expect(candidate.getByRole('heading', { name: 'Bienvenue, Nina Garnier' })).toBeVisible()
    await field(candidate, 'Mot de passe').fill('mon-secret-2026')
    await field(candidate, 'Confirmer le mot de passe').fill('mon-secret-2026')
    await candidate
      .getByRole('button', { name: 'Créer mon mot de passe et accéder à mon espace' })
      .click()
    await expect(candidate).toHaveURL(/\/dashboard\/candidat/)
  })

  test('une adresse déjà invitée est refusée', async ({ page, harness, loginAs }) => {
    const { advisor } = await harness.scenario('advisor-with-candidates', { count: 0 })
    const email = uniqueEmail('doublon')
    await loginAs(advisor, LIST)

    await invite(page, { name: 'Paul Martin', email })
    await expectFlash(page, 'Candidat ajouté.')
    await invite(page, { name: 'Paul Martin', email })
    // La fenêtre reste ouverte : erreur sous l'e-mail, saisie conservée.
    const dialog = page.getByRole('dialog')
    await expect(
      dialog.getByText('Un candidat avec cet email existe déjà dans cette organisation.')
    ).toBeVisible()
    await expect(field(dialog, 'Nom complet')).toHaveValue('Paul Martin')
    await expect(field(dialog, 'Email professionnel')).toHaveValue(email)
    await expect(rows(page).filter({ hasText: 'Paul Martin' })).toHaveCount(1)
  })

  test('au-delà de 50 candidats, la licence bloque l’invitation', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor } = await harness.scenario('advisor-with-candidates', { count: 50 })
    await loginAs(advisor, LIST)

    await invite(page, { name: 'Candidat de trop', email: uniqueEmail('limite') })
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('alert')).toContainText(
      'Limite de 50 candidats atteinte pour ce cabinet'
    )
    await expect(field(dialog, 'Nom complet')).toHaveValue('Candidat de trop')

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Candidats (50)' })).toBeVisible()
  })
})
