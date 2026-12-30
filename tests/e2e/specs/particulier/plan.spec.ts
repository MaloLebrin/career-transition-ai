import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { fillAppointment } from '../../pages/appointment_form.js'
import { expectFlash } from '../../pages/flash.js'
import { visit } from '../../pages/hydration.js'

const HOME = '/dashboard/candidat'
const INSTRUCTIONS = 'Faites le diagnostic DISC avant notre échange.'

test.describe('feuille de route d’un particulier (#218)', () => {
  test('l’expert crée une étape, le particulier la voit, le forfait reste seul maître des exercices', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    test.setTimeout(60_000)
    const { expert, candidate } = await harness.scenario('b2c-with-expert')
    const record = new AdvisorRecord(page)
    const candidatePage = otherBrowser.page
    const roadmap = candidatePage.getByRole('list', { name: 'Étapes de votre feuille de route' })

    // 1. Sans plan, l'accueil du particulier n'en parle pas.
    await otherBrowser.loginAs(candidate, HOME)
    await expect(candidatePage.getByRole('list', { name: 'Vos exercices' })).toBeVisible()
    await expect(roadmap).toBeHidden()

    // 2. L'expert crée une étape verrouillée avec un exercice du forfait.
    await loginAs(expert, AdvisorRecord.path(candidate.employeeId!))
    await page.getByRole('button', { name: 'Ajouter un RDV' }).click()
    await fillAppointment(page)
    await page.getByRole('checkbox', { name: /Diagnostic DISC.*Forfait requis/ }).check()
    await page.getByRole('button', { name: 'Créer', exact: true }).click()
    await expectFlash(page, 'RDV créé')

    await visit(candidatePage, HOME)
    await expect(roadmap).toContainText(INSTRUCTIONS)
    await expect(roadmap).toContainText('Pas encore ouverte')
    await expect(candidatePage.getByRole('list', { name: 'Vos exercices' })).toBeVisible()

    // 3. Il l'ouvre : la page de l'étape s'ouvre, l'exercice payant reste fermé.
    await record.step(1).getByTitle('Déverrouiller').click()
    await expectFlash(page, 'RDV déverrouillé')
    await visit(candidatePage, HOME)
    await roadmap.getByRole('link', { name: 'Voir le RDV 1' }).click()
    await expect(
      candidatePage.getByText(/Diagnostic DISC \(inclus dans le forfait\)/)
    ).toBeVisible()
    await visit(candidatePage, `${HOME}/exercises/disc`)
    await expect(candidatePage.getByText(/^Étape 1 \/ \d+$/)).toBeHidden()

    // 4. Il la supprime : l'accueil redevient celui d'un particulier sans plan.
    await record.step(1).getByTitle('Supprimer').click()
    await page
      .getByRole('dialog', { name: "Supprimer l'étape" })
      .getByRole('button', { name: 'Supprimer' })
      .click()
    await expect(record.step(1)).toBeHidden()
    await visit(candidatePage, HOME)
    await expect(candidatePage.getByRole('list', { name: 'Vos exercices' })).toBeVisible()
    await expect(roadmap).toBeHidden()
  })
})
