import { expect, test } from '../../fixtures.js'
import { AdvisorRecord } from '../../pages/advisor_record.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'
import { removeAccess, TEAM_SETTINGS_PATH, teamMember } from '../../pages/team_settings.js'
import { uniqueEmail } from '../../support/data.js'

/** L'administrateur d'un cabinet gère son équipe (#71). */
test.describe('équipe du cabinet', () => {
  test('un conseiller promu administrateur gère le cabinet, puis redevient conseiller', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { admin, advisor } = await harness.scenario('advisor-team')
    const promoted = otherBrowser.page
    await otherBrowser.loginAs(advisor, TEAM_SETTINGS_PATH)
    const readOnly = promoted.getByText(
      'Seul un administrateur du cabinet peut modifier ces informations.'
    )
    await expect(readOnly).toBeVisible()
    await expect(promoted.getByRole('button', { name: 'Retirer l’accès' })).toHaveCount(0)

    await loginAs(admin, TEAM_SETTINGS_PATH)
    const role = page.getByRole('combobox', { name: `Rôle de ${advisor.name}` })
    const badge = (label: string) =>
      teamMember(page, advisor).locator('span').filter({ hasText: label })
    await role.selectOption('Administrateur')
    await expect(badge('Administrateur')).toBeVisible()
    await visit(promoted, TEAM_SETTINGS_PATH)
    await expect(field(promoted, 'Nom du Cabinet')).toBeEditable()
    await expect(readOnly).toHaveCount(0)

    await role.selectOption('Conseiller')
    await expect(badge('Conseiller')).toBeVisible()
    await visit(promoted, TEAM_SETTINGS_PATH)
    await expect(readOnly).toBeVisible()
  })

  test('accès retiré : session coupée, candidats confiés à un collègue', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { admin, advisor, colleague, theirs } = await harness.scenario('advisor-team')
    const leaving = otherBrowser.page
    await otherBrowser.loginAs(colleague, AdvisorRecord.path(theirs.employeeId!))
    await expect(leaving.getByRole('heading', { name: theirs.name })).toBeVisible()

    await loginAs(admin, TEAM_SETTINGS_PATH)
    await removeAccess(page, colleague)
    await expect(teamMember(page, colleague)).toContainText('1 candidat à réassigner')

    // La session déjà ouverte est coupée à la requête suivante, et la connexion refusée.
    await visit(leaving, AdvisorRecord.path(theirs.employeeId!))
    await expect(leaving).toHaveURL(/\/auth\/login$/)
    await new LoginPage(leaving).login(colleague)
    await expect(leaving.getByText(/Ce compte est désactivé/).first()).toBeVisible()

    await page
      .getByRole('combobox', { name: `Réassigner les candidats de ${colleague.name} à` })
      .selectOption(advisor.name)
    await teamMember(page, colleague).getByRole('button', { name: 'Réassigner' }).click()
    await expect(teamMember(page, colleague)).not.toContainText('à réassigner')

    await otherBrowser.loginAs(advisor, AdvisorRecord.path(theirs.employeeId!))
    await expect(leaving.getByRole('heading', { name: theirs.name })).toBeVisible()
  })

  test('une licence libérée sert à inviter un conseiller ; l’ancien ne peut plus revenir', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { admin, advisor, seats } = await harness.scenario('cabinet-licences')
    await loginAs(admin, TEAM_SETTINGS_PATH)
    const invite = page.getByRole('button', { name: /Inviter un collaborateur/ })
    await expect(page.getByText(`${seats} / ${seats}`)).toBeVisible()
    await expect(invite).toHaveCount(0)

    await removeAccess(page, advisor)
    await invite.click()
    const dialog = page.getByRole('dialog', { name: 'Nouveau Collaborateur' })
    const newcomer = { name: 'Alex Martin', email: uniqueEmail('collaborateur') }
    await field(dialog, 'Nom complet').fill(newcomer.name)
    await field(dialog, 'Email professionnel').fill(newcomer.email)
    await dialog.getByRole('button', { name: /^Conseiller/ }).click()
    await dialog.getByRole('button', { name: "Envoyer l'invitation" }).click()
    await expect(teamMember(page, newcomer)).toBeVisible()
    await expect(invite).toHaveCount(0)

    // Plus de licence libre : rétablir l'ancien compte est refusé.
    await teamMember(page, advisor).getByRole('button', { name: 'Rétablir l’accès' }).click()
    await expect(page.getByRole('alert').filter({ hasText: /licence|Limite/i })).toBeVisible()
    await expect(teamMember(page, advisor)).toContainText('Accès retiré')

    const activation = await harness.linkPath(newcomer.email, '/onboarding/')
    const guest = otherBrowser.page
    await visit(guest, activation)
    await field(guest, 'Mot de passe').fill('mon-secret-2026')
    await field(guest, 'Confirmer le mot de passe').fill('mon-secret-2026')
    await guest.getByRole('button', { name: /Créer mon mot de passe/ }).click()
    await expect(guest).toHaveURL(/\/dashboard\/conseiller/)
  })
})
