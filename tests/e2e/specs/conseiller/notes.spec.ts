import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { visit } from '../../pages/hydration.js'
import { expectUsableWithoutHover, pageWidth, phone } from '../../pages/readability.js'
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
  // État plutôt que flash : l'ajout recharge la page, ce qui remplace le message.
  await expect(noteCard(page, content)).toBeVisible()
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
    await expect(noteCard(page, 'Note corrigée après le RDV.')).toContainText(/Modifié le/)

    await otherBrowser.loginAs(candidate, '/dashboard/candidat/profile')
    await expect(otherBrowser.page.getByText('Note corrigée après le RDV.')).toBeVisible()

    await noteCard(page, 'Note corrigée après le RDV.').getByTitle('Supprimer').click()
    await page
      .getByRole('dialog', { name: 'Supprimer la note' })
      .getByRole('button', { name: 'Supprimer' })
      .click()
    await expect(page.getByText('Aucune note', { exact: true })).toBeVisible()

    await visit(otherBrowser.page, '/dashboard/candidat/profile')
    await expect(otherBrowser.page.getByText('Note corrigée après le RDV.')).toBeHidden()
  })

  test('modifier une note supprimée dans un autre onglet : refus expliqué, saisie conservée', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor, candidate } = await harness.scenario('b2b-candidate')
    const record = AdvisorRecord.path(candidate.employeeId!)
    await loginAs(advisor, record)
    await addNote(page, SHARED_NOTE, 'Partagée')
    await noteCard(page, SHARED_NOTE).getByTitle('Modifier').click()
    const content = page.getByPlaceholder('Écris ta note ici...')
    await content.fill('Une longue correction à ne pas perdre.')

    const otherTab = await page.context().newPage()
    await visit(otherTab, record)
    await noteCard(otherTab, SHARED_NOTE).getByTitle('Supprimer').click()
    await otherTab
      .getByRole('dialog', { name: 'Supprimer la note' })
      .getByRole('button', { name: 'Supprimer' })
      .click()
    await expect(otherTab.getByText('Aucune note', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Mettre à jour' }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Note introuvable.')
    await expect(content).toHaveValue('Une longue correction à ne pas perdre.')
  })

  // Non-régression : les actions d'une note n'apparaissaient qu'au survol.
  for (const width of [390, 320]) {
    test.describe(`au doigt, ${width} px`, () => {
      test.use(phone(width))

      test('les actions d’une note se voient et se touchent sans survol', async ({
        page,
        harness,
        loginAs,
      }) => {
        const { advisor, candidate } = await harness.scenario('b2b-long-profile')
        await loginAs(advisor, AdvisorRecord.path(candidate.employeeId!))
        const edit = page.getByRole('button', { name: /^Modifier la note du / })
        await expectUsableWithoutHover(edit)
        await expectUsableWithoutHover(page.getByRole('button', { name: /^Supprimer la note du / }))
        expect(await pageWidth(page)).toBe(width)

        await edit.tap()
        await expect(page.getByRole('heading', { name: 'Modifier la note' })).toBeVisible()
      })
    })
  }
})
