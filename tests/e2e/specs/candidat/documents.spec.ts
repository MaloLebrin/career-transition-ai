import { expect, test } from '../../fixtures.js'
import { EXECUTABLE_FILE, PDF_FILE } from '../../support/files.js'

const PROFILE = '/dashboard/candidat/profile'

test.describe('documents du candidat', () => {
  test.beforeEach(async ({ harness, loginAs }) => {
    const { candidate } = await harness.scenario('b2b-candidate')
    await loginAs(candidate, PROFILE)
  })

  test('il dépose, télécharge puis supprime un CV', async ({ page }) => {
    await expect(page.getByText('Aucun document déposé.')).toBeVisible()
    await page.getByLabel('Fichier').setInputFiles(PDF_FILE)
    await page.getByLabel('Type').selectOption({ label: 'CV' })
    await page.getByRole('button', { name: 'Ajouter', exact: true }).last().click()

    const row = page.getByRole('listitem').filter({ hasText: PDF_FILE.name })
    await expect(row).toBeVisible()
    await expect(row).toContainText('CV')

    // Téléchargement relayé par le serveur (fichier privé, jamais d'URL Cloudinary).
    const downloadPromise = page.waitForEvent('download')
    await row.getByRole('link', { name: 'Télécharger' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe(PDF_FILE.name)

    await row.getByRole('button', { name: `Supprimer ${PDF_FILE.name}` }).click()
    await expect(page.getByText('Aucun document déposé.')).toBeVisible()
  })

  test('un fichier d’un type non autorisé est refusé', async ({ page }) => {
    await page.getByLabel('Fichier').setInputFiles(EXECUTABLE_FILE)
    await page.getByRole('button', { name: 'Ajouter', exact: true }).last().click()

    await expect(page.getByRole('alert').filter({ hasText: /.+/ }).first()).toBeVisible()
    await expect(page.getByText('Aucun document déposé.')).toBeVisible()
  })
})
