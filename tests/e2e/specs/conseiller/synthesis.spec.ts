import { expect, test } from '../../fixtures.js'
import { expectFlash } from '../../pages/flash.js'
import { visit } from '../../pages/hydration.js'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const synthesis = (employeeId: number) => `/dashboard/conseiller/employees/${employeeId}/synthesis`
const CANDIDATE_SYNTHESIS = '/dashboard/candidat/synthesis'
const INTERNAL = 'INTERNE-NE-PAS-DIFFUSER : piste de reconversion à valider.'

/** Statut du lien de téléchargement avec la session de cette page. */
async function downloadStatus(page: Page, url: string) {
  const response = await page.request.get(url)
  return response.status()
}

test.describe('synthèse rédigée par le conseiller', () => {
  test('rédiger, partager, générer le PDF puis retirer le partage', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    test.setTimeout(60_000)
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    await loginAs(advisor, synthesis(candidate.employeeId!))

    // 1. Rédaction : commentaires partageables, résumé, notes internes.
    await page
      .getByPlaceholder('Message au talent, recommandations, angles de lecture…')
      .fill('Beau parcours : visez le contrôle de gestion.')
    await page
      .getByPlaceholder('Si rempli, ce texte remplacera le résumé auto.')
      .fill('Profil rigoureux et fédérateur.')
    await page
      .getByPlaceholder('Préparation d’entretien, hypothèses, zones à creuser…')
      .fill(INTERNAL)
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expectFlash(page, 'Synthèse mise à jour.')
    await visit(page, synthesis(candidate.employeeId!))
    await expect(
      page.getByPlaceholder('Si rempli, ce texte remplacera le résumé auto.')
    ).toHaveValue('Profil rigoureux et fédérateur.')
    await expect(page.getByRole('button', { name: 'Générer PDF (async)' })).toBeDisabled()

    // 2. Tant qu'elle n'est pas partagée, le candidat ne la voit pas.
    await otherBrowser.loginAs(candidate, CANDIDATE_SYNTHESIS)
    await expect(otherBrowser.page.getByText(/n’est pas encore partagée/)).toBeVisible()

    // 3. Partage : commentaires et résumé visibles, notes internes jamais.
    await page.getByRole('button', { name: 'Partager au talent' }).click()
    await expect(page.getByRole('button', { name: 'Désactiver le partage' })).toBeVisible()
    await visit(otherBrowser.page, CANDIDATE_SYNTHESIS)
    await expect(
      otherBrowser.page.getByText('Beau parcours : visez le contrôle de gestion.')
    ).toBeVisible()
    await expect(otherBrowser.page.getByText('Profil rigoureux et fédérateur.')).toBeVisible()
    expect(await otherBrowser.page.content()).not.toContain('INTERNE-NE-PAS-DIFFUSER')

    // 4. PDF (queue synchrone en E2E) : téléchargeable, sans les notes internes.
    await page.getByRole('button', { name: 'Générer PDF (async)' }).click()
    const link = page.getByRole('link', { name: /Télécharger PDF/ })
    await expect(link).toBeVisible({ timeout: 20_000 })
    const downloadPromise = page.waitForEvent('download')
    await link.click()
    const download = await downloadPromise
    const bytes = await readFile(await download.path())
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(bytes.toString('latin1')).not.toContain('INTERNE-NE-PAS-DIFFUSER')
    const pdfUrl = (await link.getAttribute('href'))!
    expect(await downloadStatus(otherBrowser.page, pdfUrl)).toBe(200)

    await visit(page, '/dashboard/conseiller/pdf-exports')
    await expect(page.getByRole('heading', { name: 'Exports PDF' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: candidate.name! })).toContainText(
      'Terminé'
    )

    // 5. Retrait du partage : le candidat perd l'accès.
    await visit(page, synthesis(candidate.employeeId!))
    await page.getByRole('button', { name: 'Désactiver le partage' }).click()
    await expect(page.getByRole('button', { name: 'Partager au talent' })).toBeVisible()
    await visit(otherBrowser.page, CANDIDATE_SYNTHESIS)
    await expect(otherBrowser.page.getByText(/n’est pas encore partagée/)).toBeVisible()
    // Le lien déjà connu du candidat ne répond plus ; le conseiller garde le fichier (#222).
    expect(await downloadStatus(otherBrowser.page, pdfUrl)).toBe(404)
    expect(await downloadStatus(page, pdfUrl)).toBe(200)
  })

  test('un export PDF en échec se relance ou se supprime', async ({ page, harness, loginAs }) => {
    const { advisor, candidate } = await harness.scenario('advisor-failed-pdf')
    await loginAs(advisor, synthesis(candidate.employeeId!))

    await page.getByRole('button', { name: 'Supprimer l’export en échec' }).click()
    await expectFlash(page, 'Export PDF supprimé.')
    await expect(page.getByRole('button', { name: 'Relancer le PDF' })).toBeHidden()

    // Nouvel échec simulé, puis relance réussie.
    const again = await harness.scenario('advisor-failed-pdf')
    await loginAs(again.advisor, synthesis(again.candidate.employeeId!))
    await page.getByRole('button', { name: 'Relancer le PDF' }).click()
    await expectFlash(page, 'Génération PDF relancée.')
    await expect(page.getByRole('link', { name: /Télécharger PDF/ })).toBeVisible({
      timeout: 20_000,
    })
  })
})
