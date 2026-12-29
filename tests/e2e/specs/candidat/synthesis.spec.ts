import { expect, test } from '../../fixtures.js'
import { readFile } from 'node:fs/promises'

const SYNTHESIS = '/dashboard/candidat/synthesis'

test.describe('synthèse du candidat', () => {
  test('tant que le conseiller ne l’a pas partagée, elle reste fermée', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2b-synthesis', { shared: false })
    await loginAs(candidate, SYNTHESIS)

    await expect(page.getByText(/n’est pas encore partagée par votre expert/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Générer le PDF' })).toBeHidden()
  })

  test('partagée : commentaires visibles, notes internes jamais affichées', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('b2b-synthesis')
    await loginAs(candidate, SYNTHESIS)

    await expect(page.getByText('Synthèse partagée')).toBeVisible()
    await expect(page.getByText('Profil rigoureux, orienté résultats.')).toBeVisible()
    await expect(
      page.getByText('Très beau parcours, cap sur le contrôle de gestion.')
    ).toBeVisible()
    // Ni dans la page rendue ni dans les props Inertia sérialisées.
    expect(await page.content()).not.toContain('NOTE-INTERNE-CONFIDENTIELLE')
  })

  test('il génère puis télécharge le PDF de sa synthèse', async ({ page, harness, loginAs }) => {
    const { candidate } = await harness.scenario('b2b-synthesis')
    await loginAs(candidate, SYNTHESIS)

    // Queue `sync` en E2E : le PDF est produit pendant la requête.
    await page.getByRole('button', { name: 'Générer le PDF' }).click()
    const link = page.getByRole('link', { name: 'Télécharger le PDF' })
    await expect(link).toBeVisible({ timeout: 20_000 })

    const downloadPromise = page.waitForEvent('download')
    await link.click()
    const download = await downloadPromise
    const bytes = await readFile(await download.path())
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    // Le PDF non plus ne contient pas les notes internes (texte non compressé ou non).
    expect(bytes.toString('latin1')).not.toContain('NOTE-INTERNE-CONFIDENTIELLE')
  })

  test('particulier au forfait réglé : les textes de l’expert attendent le partage', async ({
    page,
    harness,
    loginAs,
    signOutBrowser,
  }) => {
    const { candidate, expert } = await harness.scenario('b2c-synthesis', { shared: false })
    await loginAs(candidate, SYNTHESIS)

    await expect(page.getByText('Votre synthèse', { exact: true })).toBeVisible()
    await expect(page.getByText('Aucun commentaire partagé pour le moment.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Générer le PDF' })).toBeVisible()
    expect(await page.content()).not.toContain('cap sur le contrôle de gestion')
    expect(await page.content()).not.toContain('orienté résultats')

    await signOutBrowser()
    await loginAs(expert, `/dashboard/conseiller/employees/${candidate.employeeId}/synthesis`)
    await page.getByRole('button', { name: 'Partager au talent' }).click()
    await expect(page.getByRole('button', { name: 'Désactiver le partage' })).toBeVisible()

    await signOutBrowser()
    await loginAs(candidate, SYNTHESIS)
    await expect(page.getByText('Profil rigoureux, orienté résultats.')).toBeVisible()
    await expect(
      page.getByText('Très beau parcours, cap sur le contrôle de gestion.')
    ).toBeVisible()
  })
})
