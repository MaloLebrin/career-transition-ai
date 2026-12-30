import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { visit } from '../../pages/hydration.js'

const PRIVATE_BY_ADMIN = 'Privée admin : point budget à prévoir.'
const PRIVATE_BY_ADVISOR = 'Privée conseiller : hésite entre deux pistes.'
const SHARED = 'Préparez trois exemples concrets.'

test.describe('deux conseillers du même cabinet (#230)', () => {
  test('un conseiller n’atteint ni la fiche ni les PDF du candidat d’un collègue', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor, mine, theirs } = await harness.scenario('advisor-team')
    await loginAs(advisor, '/dashboard/conseiller/employees')
    const table = page.getByRole('table')
    await expect(table.getByText('Claire Moreau')).toBeVisible()
    await expect(table.getByText('Hugo Bernard')).toBeHidden()

    await visit(page, '/dashboard/conseiller/pdf-exports')
    await expect(page.getByText('Hugo Bernard')).toBeHidden()

    const record = await page.request.get(AdvisorRecord.path(mine.employeeId!))
    expect(record.status()).toBe(200)
    const path = AdvisorRecord.path(theirs.employeeId!)
    for (const url of [path, `${path}/synthesis`, `${path}/exercises`, `${path}/dossier`]) {
      const response = await page.request.get(url)
      expect(response.status(), url).toBe(404)
      expect(await response.text()).not.toContain('Hugo Bernard')
    }
  })

  test('l’admin confie une fiche sans conseiller, qui apparaît chez le conseiller', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { admin, advisor, orphan } = await harness.scenario('advisor-team')
    await loginAs(admin, '/dashboard/conseiller/employees')
    const table = page.getByRole('table')
    await expect(table.getByText('Hugo Bernard')).toBeVisible()
    await page
      .getByRole('combobox', { name: 'Filtrer par conseiller' })
      .selectOption('Sans conseiller actif')
    await expect(table.getByText('Hugo Bernard')).toBeHidden()
    await table.getByText('Inès Laurent').click()

    await expect(page.getByText(/Aucun conseiller ne suit ce candidat/)).toBeVisible()
    await page
      .getByRole('combobox', { name: 'Confier ce candidat à' })
      .selectOption('Camille Durand')
    await page.getByRole('button', { name: 'Confier', exact: true }).click()
    await expect(page.getByText(/Aucun conseiller ne suit ce candidat/)).toBeHidden()

    await otherBrowser.loginAs(advisor, AdvisorRecord.path(orphan.employeeId!))
    await expect(otherBrowser.page.getByRole('heading', { name: 'Inès Laurent' })).toBeVisible()
  })

  test('une note privée ne se lit que par son auteur, admin compris', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { admin, advisor, mine } = await harness.scenario('advisor-team')
    const record = AdvisorRecord.path(mine.employeeId!)
    await loginAs(advisor, record)
    await expect(page.getByText(PRIVATE_BY_ADVISOR)).toBeVisible()
    await expect(page.getByText(SHARED)).toBeVisible()
    // Ni affichée ni envoyée dans les props de la page.
    expect(await page.content()).not.toContain(PRIVATE_BY_ADMIN)

    await otherBrowser.loginAs(admin, record)
    await expect(otherBrowser.page.getByText(PRIVATE_BY_ADMIN)).toBeVisible()
    await expect(otherBrowser.page.getByText(SHARED)).toBeVisible()
    expect(await otherBrowser.page.content()).not.toContain(PRIVATE_BY_ADVISOR)
  })
})
