import { expect, test } from '../../fixtures.js'
import { expectFlash } from '../../pages/flash.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'
import { readFile } from 'node:fs/promises'

const record = (employeeId: number) => `/dashboard/conseiller/employees/${employeeId}`

test.describe('fiche candidat du conseiller', () => {
  test('« Renvoyer l’invitation » envoie un nouveau lien d’activation', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { advisor, candidate } = await harness.scenario('b2b-invited')
    const firstLink = await harness.linkPath(candidate.email, '/onboarding/')
    await loginAs(advisor, record(candidate.employeeId))

    await page.getByRole('button', { name: 'Renvoyer l’invitation' }).click()
    await expectFlash(page, 'Lien d’onboarding renvoyé.')
    const secondLink = await harness.linkPath(candidate.email, '/onboarding/')
    expect(secondLink).not.toBe(firstLink)

    // Observation (docs/E2E.md) : l'ancien lien reste valide, contrairement aux
    // liens de mot de passe (un seul actif). Sans risque tant que l'adresse ne
    // peut pas changer ; on vérifie ici le nouveau lien.
    await visit(otherBrowser.page, secondLink)
    await expect(
      otherBrowser.page.getByRole('heading', { name: `Bienvenue, ${candidate.name}` })
    ).toBeVisible()
  })

  test('archiver puis restaurer une fiche', async ({ page, harness, loginAs }) => {
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    await loginAs(advisor, record(candidate.employeeId!))

    await page.getByRole('button', { name: 'Archiver', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Archiver ce candidat' })
    await expect(dialog).toContainText('ne pourra plus se connecter')
    await expect(dialog).toContainText('aucune donnée n’est supprimée')
    await dialog.getByRole('button', { name: 'Archiver' }).click()
    await expectFlash(page, 'Candidat archivé.')

    // Visible dans la liste filtrée sur « Archivé ».
    await visit(page, '/dashboard/conseiller/employees?status=archived')
    await expect(page.getByRole('row').filter({ hasText: candidate.name! })).toContainText(
      'Archivé'
    )

    await visit(page, record(candidate.employeeId!))
    await page.getByRole('button', { name: 'Restaurer' }).click()
    await expectFlash(page, 'Candidat restauré.')
    await expect(page.getByRole('button', { name: 'Archiver', exact: true })).toBeVisible()
  })

  /** #228 : simple étiquette de suivi, rendue par la restauration. */
  test('mettre en pause : statut conservé après archivage, accès du candidat intact', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    await loginAs(advisor, record(candidate.employeeId!))
    const status = page.getByRole('combobox', { name: 'Statut du suivi' })

    await status.selectOption('En pause')
    await page.getByRole('button', { name: 'Enregistrer le statut' }).click()
    await expectFlash(page, 'Statut mis à jour.')
    await otherBrowser.loginAs(candidate, '/dashboard/candidat')

    await page.getByRole('button', { name: 'Archiver', exact: true }).click()
    await page
      .getByRole('dialog', { name: 'Archiver ce candidat' })
      .getByRole('button', { name: 'Archiver' })
      .click()
    await expectFlash(page, 'Candidat archivé.')
    await expect(status).toBeHidden()

    await page.getByRole('button', { name: 'Restaurer' }).click()
    await expectFlash(page, 'Candidat restauré.')
    await expect(status).toHaveValue('on-hold')
  })

  /** #213 : archiver ferme l'espace du candidat, restaurer le rouvre avec le même mot de passe. */
  test('archiver coupe l’accès du candidat, restaurer le lui rend', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    await otherBrowser.loginAs(candidate, '/dashboard/candidat')
    await loginAs(advisor, record(candidate.employeeId!))
    const sidebarLink = page
      .getByRole('complementary')
      .getByRole('link', { name: candidate.name!, exact: true })
    await expect(sidebarLink).toBeVisible()

    await page.getByRole('button', { name: 'Archiver', exact: true }).click()
    await page
      .getByRole('dialog', { name: 'Archiver ce candidat' })
      .getByRole('button', { name: 'Archiver' })
      .click()
    await expectFlash(page, 'Candidat archivé.')
    await visit(page, '/dashboard/conseiller')
    await expect(sidebarLink).toBeHidden()

    // La session ouverte est coupée à la requête suivante.
    const refusal = /Votre accompagnement est archivé/
    await visit(otherBrowser.page, '/dashboard/candidat')
    await expect(otherBrowser.page).toHaveURL(/\/auth\/login$/)
    await expectFlash(otherBrowser.page, refusal)

    // Mauvais mot de passe : rien ne révèle l'archivage ; bon mot de passe : message clair.
    const login = new LoginPage(otherBrowser.page)
    await login.login({ email: candidate.email, password: 'mauvais-mot-de-passe' })
    await expect(otherBrowser.page.getByText('Identifiants invalides').first()).toBeVisible()
    await expect(otherBrowser.page.getByText(refusal)).toBeHidden()
    await login.login(candidate)
    await expectFlash(otherBrowser.page, refusal)
    await expect(otherBrowser.page).toHaveURL(/\/auth\/login$/)

    await visit(page, record(candidate.employeeId!))
    await page.getByRole('button', { name: 'Restaurer' }).click()
    await expectFlash(page, 'Candidat restauré.')

    await login.login(candidate)
    await expect(otherBrowser.page).toHaveURL(/\/dashboard\/candidat$/)
  })

  test('invitation d’un candidat archivé : bouton masqué, lien reçu refusé puis rétabli', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { advisor, candidate } = await harness.scenario('b2b-invited')
    const link = await harness.linkPath(candidate.email, '/onboarding/')
    await loginAs(advisor, record(candidate.employeeId))
    await page.getByRole('button', { name: 'Archiver', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Archiver' }).click()
    await expect(page.getByRole('button', { name: 'Restaurer' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Renvoyer l’invitation' })).toBeHidden()

    await visit(otherBrowser.page, link)
    await expect(otherBrowser.page).toHaveURL(/\/auth\/login$/)
    await expectFlash(otherBrowser.page, /Votre accompagnement est archivé/)

    await page.getByRole('button', { name: 'Restaurer' }).click()
    await expectFlash(page, 'Candidat restauré.')
    await visit(otherBrowser.page, link)
    await expect(
      otherBrowser.page.getByRole('heading', { name: `Bienvenue, ${candidate.name}` })
    ).toBeVisible()
  })

  test('« Télécharger le dossier » produit une archive ZIP', async ({ page, harness, loginAs }) => {
    const { advisor, candidate } = await harness.scenario('b2b-candidate', { withHistory: true })
    await loginAs(advisor, record(candidate.employeeId!))

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Télécharger le dossier' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.zip$/)
    const bytes = await readFile(await download.path())
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004')
  })

  test('la barre latérale filtre les candidats et ouvre leur fiche', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor } = await harness.scenario('advisor-with-candidates', { count: 4 })
    await loginAs(advisor, '/dashboard/conseiller')

    const sidebarFilter = page.getByPlaceholder('Filtrer par nom...')
    await sidebarFilter.fill('Zoé')
    const sidebar = page.locator('nav, aside').filter({ has: sidebarFilter })
    await expect(sidebar.getByRole('link', { name: 'Candidat E2E 02' })).toBeHidden()
    await sidebar.getByRole('link', { name: 'Zoé Lambert' }).click()
    await expect(page).toHaveURL(/\/dashboard\/conseiller\/employees\/\d+$/)
    await expect(page.getByRole('heading', { name: 'Zoé Lambert' })).toBeVisible()
  })
})
