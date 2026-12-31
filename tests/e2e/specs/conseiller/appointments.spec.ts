import { readFile } from 'node:fs/promises'
import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { expectFlash } from '../../pages/flash.js'
import { visit } from '../../pages/hydration.js'
import { expectUsableWithoutHover, pageWidth, phone } from '../../pages/readability.js'

const CANDIDATE_HOME = '/dashboard/candidat'

test.describe('rendez-vous : statut et agenda (#237)', () => {
  test('annuler un rendez-vous : confirmé, visible du candidat, repris dans l’agenda', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    test.setTimeout(60_000)
    const { advisor, candidate } = await harness.scenario('b2b-appointments')
    const candidatePage = otherBrowser.page
    await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))

    // 1. Passé : son issue se note, et se corrige.
    await page.getByRole('button', { name: 'Terminé : RDV 1' }).click()
    await expectFlash(page, 'Statut enregistré : RDV terminé')
    await page.getByRole('button', { name: 'Remettre à planifié : RDV 1' }).click()
    await expect(page.getByRole('button', { name: 'Absent : RDV 1' })).toBeVisible()

    // 2. À venir : ni « Terminé » ni « Absent », et l'annulation se confirme.
    await expect(page.getByRole('button', { name: 'Terminé : RDV 2' })).toBeHidden()
    await page.getByRole('button', { name: 'Annuler le RDV 2' }).click()
    const dialog = page.getByRole('dialog', { name: 'Annuler le RDV 2 ?' })
    await dialog.getByRole('button', { name: 'Garder le rendez-vous' }).click()
    await expect(page.getByText('RDV annulé', { exact: true })).toBeHidden()
    await page.getByRole('button', { name: 'Annuler le RDV 2' }).click()
    await dialog.getByRole('button', { name: 'Annuler le rendez-vous' }).click()
    await expectFlash(page, 'Statut enregistré : RDV annulé')
    await expect(dialog).toBeHidden()
    await expect(page.getByText('RDV annulé', { exact: true })).toBeVisible()

    // 3. Il quitte les rendez-vous à venir du conseiller.
    await visit(page, '/dashboard/conseiller')
    await expect(page.getByText(/Aucun rendez-vous/).first()).toBeVisible()

    // 4. Le candidat le voit annulé, sans pouvoir y toucher, et télécharge le fichier.
    await otherBrowser.loginAs(candidate, CANDIDATE_HOME)
    await expect(candidatePage.getByText('RDV annulé', { exact: true })).toBeVisible()
    await expect(candidatePage.getByRole('button', { name: /Remettre à planifié/ })).toHaveCount(0)
    const [download] = await Promise.all([
      candidatePage.waitForEvent('download'),
      candidatePage.getByRole('link', { name: 'Mettre à jour mon agenda : RDV 2' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^rendez-vous-\d+\.ics$/)
    expect(await readFile(await download.path(), 'utf8')).toContain('STATUS:CANCELLED')
  })

  test.describe('au doigt, 320 px', () => {
    test.use(phone(320))

    test('les actions et la confirmation tiennent dans l’écran', async ({
      page,
      harness,
      loginAs,
    }) => {
      const { advisor, candidate } = await harness.scenario('b2b-appointments')
      await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))
      for (const name of ['Terminé : RDV 1', 'Absent : RDV 1', 'Annuler le RDV 1']) {
        await expectUsableWithoutHover(page.getByRole('button', { name, exact: true }))
      }
      expect(await pageWidth(page)).toBe(320)
      await page.getByRole('button', { name: 'Annuler le RDV 2', exact: true }).tap()
      await expect(
        page.getByRole('dialog').getByRole('button', { name: 'Annuler le rendez-vous' })
      ).toBeInViewport({ ratio: 1 })
    })
  })
})
