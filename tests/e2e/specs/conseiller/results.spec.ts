import { expect, test } from '../../fixtures.js'
import { expectFlash } from '../../pages/flash.js'

const exercises = (employeeId: number) => `/dashboard/conseiller/employees/${employeeId}/exercises`

test.describe('résultats d’exercices côté conseiller', () => {
  test('liste puis détail d’un résultat', async ({ page, harness, loginAs }) => {
    const { advisor, candidate } = await harness.scenario('advisor-candidate-results')
    await loginAs(advisor, exercises(candidate.employeeId!))

    await expect(page.getByRole('heading', { name: 'Résultats des exercices' })).toBeVisible()
    await page.getByRole('link', { name: /Recherche de Valeurs/ }).click()

    await expect(page).toHaveURL(/\/exercises\/results\/values$/)
    await expect(
      page.getByRole('heading', { name: 'Recherche de Valeurs', level: 1 })
    ).toBeVisible()
    await expect(page.getByText(`Résultat de ${candidate.name}`)).toBeVisible()
    await expect(page.getByText("L'autonomie").first()).toBeVisible()
    await expect(page.getByText('Simone Veil')).toBeVisible()
  })

  test('réinitialiser un exercice le rouvre pour le candidat', async ({
    page,
    harness,
    loginAs,
    otherBrowser,
  }) => {
    const { advisor, candidate } = await harness.scenario('advisor-candidate-results')
    await loginAs(advisor, `${exercises(candidate.employeeId!)}/results/values`)

    await page.getByRole('button', { name: 'Réinitialiser l’exercice' }).click()
    const dialog = page.getByRole('dialog', { name: 'Réinitialiser l’exercice' })
    await expect(dialog).toContainText('Le candidat pourra refaire l’exercice')
    await dialog.getByRole('button', { name: 'Réinitialiser' }).click()

    await expectFlash(page, 'Exercice réinitialisé.')
    await expect(page).toHaveURL(new RegExp(`${exercises(candidate.employeeId!)}$`))
    await expect(page.getByRole('link', { name: /Recherche de Valeurs/ })).toBeHidden()
    await expect(page.getByRole('link', { name: /Questionnaire Personnalité/ })).toBeVisible()

    // Le candidat repart d'une page vierge : le classement est à refaire.
    await otherBrowser.loginAs(candidate, '/dashboard/candidat/exercises/values')
    await expect(otherBrowser.page.getByText('Votre hiérarchie (0/10)')).toBeVisible()
  })

  test('une analyse IA en échec peut être relancée', async ({ page, harness, loginAs }) => {
    const { advisor, candidate } = await harness.scenario('advisor-candidate-results')
    await loginAs(advisor, `${exercises(candidate.employeeId!)}/results/personality`)

    const failure = page
      .getByRole('alert')
      .filter({ hasText: 'L’analyse IA n’a pas pu être générée' })
    await expect(failure).toBeVisible()
    const retry = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/analysis/retry')
    )
    await page.getByRole('button', { name: 'Relancer l’analyse' }).click()
    const response = await retry
    expect(response.status()).toBeLessThan(400)
    // Le statut d'échec n'est plus affiché une fois l'analyse relancée.
    await expect(failure).toBeHidden()
    // L'analyse s'écrit en arrière-plan : on relit la page jusqu'à la voir.
    await expect(async () => {
      await page.reload()
      await expect(page.getByText(/Analyse simulée/).first()).toBeVisible({ timeout: 2000 })
    }).toPass()
  })
})
