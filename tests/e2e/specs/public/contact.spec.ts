import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { uniqueEmail } from '../../support/data.js'
import type { Page } from '@playwright/test'

async function fillContactForm(page: Page, email: string) {
  await field(page, 'Nom').fill('Camille Martin')
  await field(page, 'Email').fill(email)
  await field(page, 'Téléphone').fill('+33 6 12 34 56 78')
  await field(page, 'Cabinet / Organisation').fill('Cabinet Horizon')
  await field(page, 'Message').fill('Bonjour, je souhaite en savoir plus sur votre accompagnement.')
}

test.describe('formulaire de contact', () => {
  test('une demande valide est envoyée et confirmée par e-mail', async ({ page, harness }) => {
    const email = uniqueEmail('contact')
    await visit(page, '/contact')
    await fillContactForm(page, email)
    await page.getByRole('button', { name: 'Envoyer le message' }).click()

    await expect(page.getByRole('status')).toContainText('Message envoyé !')
    const confirmation = await harness.lastMail(email)
    expect(confirmation, 'e-mail de confirmation au demandeur').toBeDefined()
  })

  test('les champs requis sont signalés sans envoyer la demande', async ({ page }) => {
    await visit(page, '/contact')
    await field(page, 'Message').fill('court')
    await page.getByRole('button', { name: 'Envoyer le message' }).click()

    await expect(field(page, 'Nom')).toHaveAttribute('aria-invalid', 'true')
    await expect(field(page, 'Email')).toHaveAttribute('aria-invalid', 'true')
    await expect(field(page, 'Message')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('Message envoyé !')).toBeHidden()
  })

  test('une adresse bloquée voit le même succès, sans rien recevoir', async ({ page, harness }) => {
    const { email } = await harness.scenario('blocked-contact', { email: uniqueEmail('contact') })
    await visit(page, '/contact')
    await fillContactForm(page, email)
    await page.getByRole('button', { name: 'Envoyer le message' }).click()

    // Ne jamais révéler le blocage : même écran qu'une demande acceptée.
    await expect(page.getByRole('status')).toContainText('Message envoyé !')
    expect(await harness.mails(email)).toEqual([])
  })
})
