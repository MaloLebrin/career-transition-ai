import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { visit } from '../../pages/hydration.js'

/** Deux cabinets ne se voient jamais : ressource de l'autre → 404, jamais 403 (qui la révélerait). */
test('l’administrateur d’un cabinet n’atteint aucun candidat d’un autre cabinet', async ({
  page,
  harness,
  loginAs,
}) => {
  const own = await harness.scenario('advisor-team')
  const foreign = await harness.scenario('b2b-long-profile')
  await loginAs(own.admin, '/dashboard/conseiller/employees')
  const table = page.getByRole('table')
  await expect(table.getByText(own.theirs.name)).toBeVisible()
  await expect(table.getByText(foreign.candidate.name)).toHaveCount(0)

  // La recherche ne franchit pas non plus la limite du cabinet.
  await visit(page, `/dashboard/conseiller/employees?search=${foreign.candidate.name}`)
  await expect(page.getByText(foreign.candidate.email)).toHaveCount(0)

  const record = AdvisorRecord.path(foreign.candidate.employeeId!)
  for (const url of [record, `${record}/synthesis`, `${record}/exercises`, `${record}/dossier`]) {
    const response = await page.request.get(url)
    expect(response.status(), url).toBe(404)
    expect(await response.text(), url).not.toContain(foreign.candidate.email)
  }
})
