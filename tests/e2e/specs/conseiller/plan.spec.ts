import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { expectFlash } from '../../pages/flash.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { expectUsableWithoutHover, pageWidth, phone } from '../../pages/readability.js'
import type { Page } from '@playwright/test'

const CANDIDATE_EXERCISES = '/dashboard/candidat/exercises'

/** Prochain jour ouvré au format jj/mm/aaaa (DateTimePicker). */
function upcomingDate(): string {
  const date = new Date()
  date.setDate(date.getDate() + 7)
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

async function fillAppointment(page: Page) {
  const when = page.getByRole('group', { name: /Date et heure du RDV/ })
  await field(page, 'Date et heure du RDV').fill(upcomingDate())
  await field(page, 'Date et heure du RDV').press('Escape')
  await when.locator('select').selectOption('10:00')
  await field(page, 'Lieu ou lien visio').fill('https://meet.example.test/rdv')
  await page
    .getByPlaceholder('Instructions à destination du candidat avant ce RDV...')
    .fill('Faites le diagnostic DISC avant notre échange.')
}

test.describe('feuille de route : conseiller et candidat', () => {
  test('un RDV verrouillé, puis ouvert, puis refermé, pilote l’accès du candidat', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    test.setTimeout(60_000)
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    const record = new AdvisorRecord(page)
    await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))
    await otherBrowser.loginAs(candidate, CANDIDATE_EXERCISES)
    const candidatePage = otherBrowser.page
    const discLocked = candidatePage
      .getByRole('list', { name: 'Exercices' })
      .getByLabel('Diagnostic DISC (verrouillé)')

    // 1. Le conseiller crée un RDV avec le DISC : verrouillé par défaut.
    await page.getByRole('button', { name: 'Ajouter un RDV' }).click()
    await expect(page.getByRole('heading', { name: 'Nouveau RDV 1' })).toBeVisible()
    await fillAppointment(page)
    await page.getByRole('checkbox', { name: 'Diagnostic DISC' }).check()
    await expect(page.getByRole('checkbox', { name: /RDV verrouillé/ })).toBeChecked()
    await page.getByRole('button', { name: 'Créer', exact: true }).click()
    await expectFlash(page, 'RDV créé')
    await expect(record.step(1)).toContainText('Verrouillée')

    await visit(candidatePage, CANDIDATE_EXERCISES)
    await expect(discLocked).toBeVisible()

    // 2. Il le déverrouille : le candidat peut ouvrir l'exercice.
    await record.step(1).getByTitle('Déverrouiller').click()
    await expectFlash(page, 'RDV déverrouillé')
    await visit(candidatePage, CANDIDATE_EXERCISES)
    await expect(discLocked).toBeHidden()
    await candidatePage.getByRole('link', { name: /Diagnostic DISC/ }).click()
    await expect(candidatePage.getByText(/^Étape 1 \/ \d+$/)).toBeVisible()

    // 3. Il le referme : l'accès direct est refusé.
    await record.step(1).getByTitle('Verrouiller').click()
    await expectFlash(page, 'RDV verrouillé')
    await visit(candidatePage, `${CANDIDATE_EXERCISES}/disc`)
    await expect(candidatePage.getByRole('heading', { name: 'Accès verrouillé' })).toBeVisible()
  })

  test('modifier puis supprimer un RDV', async ({ page, harness, loginAs }) => {
    const { advisor, candidate } = await harness.scenario('b2b-with-plan', {
      unlocked: ['motivation'],
    })
    const record = new AdvisorRecord(page)
    await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))
    await expect(record.step(1)).toBeVisible()

    await record.step(1).getByTitle('Modifier').click()
    await expect(page.getByRole('heading', { name: 'Modifier RDV 1' })).toBeVisible()
    await fillAppointment(page)
    await page.getByRole('button', { name: 'Mettre à jour' }).click()
    await expectFlash(page, 'RDV mis à jour')

    await record.step(1).getByTitle('Supprimer').click()
    const dialog = page.getByRole('dialog', { name: "Supprimer l'étape" })
    await dialog.getByRole('button', { name: 'Supprimer' }).click()
    await expectFlash(page, 'RDV supprimé')
    await expect(page.getByRole('heading', { name: 'RDV 1', exact: true })).toBeHidden()
  })

  // Non-régression : les actions d'un RDV n'apparaissaient qu'au survol.
  for (const width of [390, 320]) {
    test.describe(`au doigt, ${width} px`, () => {
      test.use(phone(width))

      test('les actions d’un RDV se voient et se touchent sans survol', async ({
        page,
        harness,
        loginAs,
      }) => {
        const { advisor, candidate } = await harness.scenario('b2b-with-plan', {
          unlocked: ['motivation'],
          locked: ['disc'],
        })
        await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))
        const names = ['Verrouiller le RDV 1', 'Déverrouiller le RDV 2']
          .concat(['Modifier le RDV 1', 'Supprimer le RDV 1'])
          .concat(['Modifier le RDV 2', 'Supprimer le RDV 2'])
        for (const name of names) {
          await expectUsableWithoutHover(page.getByRole('button', { name, exact: true }))
        }
        expect(await pageWidth(page)).toBe(width)

        await page.getByRole('button', { name: 'Modifier le RDV 1', exact: true }).tap()
        await expect(page.getByRole('heading', { name: 'Modifier RDV 1' })).toBeVisible()
      })
    })
  }
})
