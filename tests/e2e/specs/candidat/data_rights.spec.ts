import { expect, test } from '../../fixtures.js'
import { readFile } from 'node:fs/promises'

const PROFILE = '/dashboard/candidat/profile'

test.describe('droits RGPD du candidat', () => {
  test.beforeEach(async ({ harness, loginAs }) => {
    const { candidate } = await harness.scenario('b2b-candidate')
    await loginAs(candidate, PROFILE)
  })

  test('il télécharge l’archive de ses données', async ({ page }) => {
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Télécharger mes données' }).click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toMatch(/\.zip$/)
    const bytes = await readFile(await download.path())
    // Signature ZIP (« PK\x03\x04 ») et une taille plausible.
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004')
    expect(bytes.byteLength).toBeGreaterThan(200)
  })

  test('il demande l’effacement de ses données', async ({ page }) => {
    await page.getByRole('button', { name: 'Demander l’effacement de mes données' }).click()
    const dialog = page.getByRole('dialog', { name: 'Demander l’effacement de vos données ?' })
    await dialog.getByRole('button', { name: 'Annuler' }).click()
    await expect(dialog).toHaveCount(0)

    await page.getByRole('button', { name: 'Demander l’effacement de mes données' }).click()
    await dialog.getByRole('button', { name: 'Envoyer la demande' }).click()
    await expect(
      page.getByRole('status').filter({ hasText: 'Demande d’effacement envoyée le' })
    ).toBeVisible()
  })
})
