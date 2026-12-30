import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { uniqueEmail } from '../../support/data.js'

/** Inscriptions des particuliers fermées : une adresse suffit pour être prévenu (#227). */
test.describe('liste d’attente des particuliers', () => {
  test.beforeEach(async ({ withConfig }) => {
    await withConfig({ 'registration.candidateEnabled': false })
  })

  for (const path of ['/particuliers', '/tarifs']) {
    test(`une adresse est enregistrée et confirmée depuis ${path}`, async ({ page, harness }) => {
      const email = uniqueEmail('attente')
      await visit(page, path)
      await field(page, 'Email').fill(email)
      await page.getByRole('button', { name: 'Me prévenir' }).click()

      await expect(page.getByRole('status')).toContainText('C’est noté !')
      const confirmation = await harness.lastMail(email)
      expect(confirmation, 'e-mail de confirmation').toBeDefined()
      expect(confirmation!.subject).toContain('liste d’attente')
    })
  }

  test('une adresse invalide est signalée', async ({ page }) => {
    await visit(page, '/particuliers')
    await field(page, 'Email').fill('pas-une-adresse')
    await page.getByRole('button', { name: 'Me prévenir' }).click()

    await expect(field(page, 'Email')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('C’est noté !')).toBeHidden()
  })

  test('une adresse bloquée voit le même succès, sans rien recevoir', async ({ page, harness }) => {
    const { email } = await harness.scenario('blocked-contact', { email: uniqueEmail('attente') })
    await visit(page, '/particuliers')
    await field(page, 'Email').fill(email)
    await page.getByRole('button', { name: 'Me prévenir' }).click()

    await expect(page.getByRole('status')).toContainText('C’est noté !')
    expect(await harness.mails(email)).toEqual([])
  })
})
