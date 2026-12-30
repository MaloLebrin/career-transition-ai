import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'

const SUPPORT = '/dashboard/candidat/accompagnement'
const REQUESTS = '/dashboard/super-admin/expert-requests'

/** Demande d'accompagnement d'un particulier, jusqu'à l'expert (#103, #105). */
test('demande envoyée, expert assigné par le super admin, puis échange en temps réel', async ({
  page,
  harness,
  loginAs,
  signOutBrowser,
  otherBrowser,
}) => {
  const { candidate, expert } = await harness.scenario('b2c-candidate', { paid: true })
  const { superAdmin } = await harness.scenario('super-admin')
  const theirs = otherBrowser.page
  await otherBrowser.loginAs(candidate, SUPPORT)
  await field(theirs, 'Votre demande').fill('Je souhaite préparer un entretien.')
  await field(theirs, 'Vos disponibilités').fill('Le mardi matin')
  await theirs.getByRole('button', { name: 'Envoyer ma demande' }).click()
  await expect(theirs.getByRole('status', { name: 'Votre demande d’accompagnement' })).toBeVisible()

  await loginAs(superAdmin, REQUESTS)
  const request = page.getByRole('listitem', { name: `Demande de ${candidate.name}` })
  await expect(request).toContainText('Le mardi matin')
  await request.getByRole('combobox', { name: /Expert/ }).selectOption({ value: String(expert.id) })
  await request.getByRole('button', { name: 'Assigner' }).click()
  await expect(request).toContainText(`Expert assigné : ${expert.name}`)

  await visit(theirs, SUPPORT)
  await expect(theirs.getByText(`Votre expert : ${expert.name}`)).toBeVisible()

  // Chat : chacun garde sa page ouverte, aucun rechargement.
  await visit(theirs, '/dashboard/candidat/chat')
  await theirs.getByRole('textbox', { name: 'Votre message' }).fill('Bonjour, êtes-vous là ?')
  await theirs.getByRole('button', { name: 'Envoyer' }).click()
  const candidateLog = theirs.getByRole('log', { name: 'Messages' })
  await expect(candidateLog).toContainText('Bonjour, êtes-vous là ?')

  await signOutBrowser()
  await loginAs(expert, '/dashboard/conseiller/chat')
  await page
    .getByRole('link')
    .filter({ hasText: `Candidat #${candidate.employeeId}` })
    .click()
  const expertLog = page.getByRole('log', { name: 'Messages' })
  await expect(expertLog).toContainText('Bonjour, êtes-vous là ?')
  await page.getByRole('textbox', { name: 'Votre message' }).fill('Oui, commençons.')
  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect(candidateLog).toContainText('Oui, commençons.')

  await theirs.getByRole('textbox', { name: 'Votre message' }).fill('Parfait, merci.')
  await theirs.getByRole('textbox', { name: 'Votre message' }).press('Enter')
  await expect(expertLog).toContainText('Parfait, merci.')
})

test('demande refusée : le candidat en lit le motif', async ({
  page,
  harness,
  loginAs,
  signOutBrowser,
}) => {
  const { superAdmin, candidate } = await harness.scenario('expert-request')
  await loginAs(superAdmin, REQUESTS)
  const request = page.getByRole('listitem', { name: `Demande de ${candidate.name}` })
  await request.getByRole('button', { name: 'Refuser la demande' }).click()
  await field(request, 'Motif du refus').fill('Aucun expert disponible ce mois-ci.')
  await request.getByRole('button', { name: 'Confirmer le refus' }).click()
  await expect(request.getByText('Refusée', { exact: true })).toBeVisible()

  await signOutBrowser()
  await loginAs(candidate, SUPPORT)
  await expect(page.getByText(/Aucun expert disponible ce mois-ci\./)).toBeVisible()
})
