import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { expectFlash } from '../../pages/flash.js'
import { visit } from '../../pages/hydration.js'
import type { Page } from '@playwright/test'

const PRIVATE_NOTE = 'NOTE-PRIVEE : hésite entre deux pistes, à creuser.'
const SHARED_NOTE = 'Bravo pour votre diagnostic, préparez trois exemples concrets.'

/** En-tête « Notes de suivi » et son bouton « Ajouter » (d'autres « Ajouter » existent sur la fiche). */
function notesHeader(page: Page) {
  return page
    .locator('div')
    .filter({ has: page.getByRole('heading', { name: 'Notes de suivi' }) })
    .filter({ has: page.getByRole('button', { name: 'Ajouter', exact: true }) })
    .last()
}

/** Carte d'une note, repérée par son contenu (unique dans ces tests). */
function noteCard(page: Page, content: string) {
  return page
    .locator('div')
    .filter({ hasText: content })
    .filter({ has: page.getByTitle('Modifier') })
    .last()
}

async function addNote(page: Page, content: string, visibility: 'Privée' | 'Partagée') {
  await notesHeader(page).getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nouvelle note' })).toBeVisible()
  await page.getByRole('button', { name: new RegExp(`^${visibility}`) }).click()
  await page.getByPlaceholder('Écris ta note ici...').fill(content)
  await page.getByRole('button', { name: 'Ajouter la note' }).click()
  await expectFlash(page, 'Note ajoutée')
}

test.describe('notes du conseiller', () => {
  test('le candidat lit la note partagée, jamais la note privée', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))

    await addNote(page, PRIVATE_NOTE, 'Privée')
    await addNote(page, SHARED_NOTE, 'Partagée')
    await expect(noteCard(page, PRIVATE_NOTE)).toContainText('Privée')
    await expect(noteCard(page, SHARED_NOTE)).toContainText('Partagée')

    await otherBrowser.loginAs(candidate, '/dashboard/candidat/profile')
    const candidatePage = otherBrowser.page
    await expect(candidatePage.getByText('Notes de mon conseiller')).toBeVisible()
    await expect(candidatePage.getByText(SHARED_NOTE)).toBeVisible()
    // Ni affichée ni sérialisée dans les props Inertia de la page.
    expect(await candidatePage.content()).not.toContain('NOTE-PRIVEE')
  })

  test('modifier puis supprimer une note', async ({ page, harness, loginAs, otherBrowser }) => {
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))
    await addNote(page, SHARED_NOTE, 'Partagée')

    await noteCard(page, SHARED_NOTE).getByTitle('Modifier').click()
    await expect(page.getByRole('heading', { name: 'Modifier la note' })).toBeVisible()
    await page.getByPlaceholder('Écris ta note ici...').fill('Note corrigée après le RDV.')
    await page.getByRole('button', { name: 'Mettre à jour' }).click()
    await expectFlash(page, 'Note mise à jour')
    await expect(noteCard(page, 'Note corrigée après le RDV.')).toContainText(/Modifié le/)

    await otherBrowser.loginAs(candidate, '/dashboard/candidat/profile')
    await expect(otherBrowser.page.getByText('Note corrigée après le RDV.')).toBeVisible()

    await noteCard(page, 'Note corrigée après le RDV.').getByTitle('Supprimer').click()
    await page
      .getByRole('dialog', { name: 'Supprimer la note' })
      .getByRole('button', { name: 'Supprimer' })
      .click()
    await expectFlash(page, 'Note supprimée')
    await expect(page.getByText('Aucune note', { exact: true })).toBeVisible()

    await visit(otherBrowser.page, '/dashboard/candidat/profile')
    await expect(otherBrowser.page.getByText('Note corrigée après le RDV.')).toBeHidden()
  })
})
