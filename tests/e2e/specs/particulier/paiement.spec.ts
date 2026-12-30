import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures.js'
import { visit } from '../../pages/hydration.js'

/** Retour de Stripe après l'achat du forfait (#102, #212). Stripe est simulé. */

const SUCCESS = '/dashboard/candidat/billing/success'

/** Depuis l'offre : consentements, « Payer », page Stripe simulée ; rend l'id de session. */
async function goToStripe(page: Page): Promise<string> {
  await page.route('https://checkout.stripe.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Page Stripe simulée</h1>' })
  )
  await visit(page, '/dashboard/candidat/offre')
  await page.getByRole('checkbox', { name: /conditions générales de vente/ }).check()
  await page.getByRole('checkbox', { name: /rétractation/ }).check()
  await page.getByRole('button', { name: /^Payer/ }).click()
  await page.waitForURL('https://checkout.stripe.test/pay/*')
  return new URL(page.url()).pathname.split('/').at(-1)!
}

test('paiement confirmé au retour : les résultats sont débloqués', async ({
  harness,
  loginAs,
  page,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate')
  await loginAs(candidate)
  const sessionId = await goToStripe(page)

  await harness.payStripeSession(sessionId)
  await visit(page, `${SUCCESS}?session_id=${sessionId}`)

  await expect(
    page.getByRole('heading', { name: 'Merci, vos résultats sont débloqués' })
  ).toBeVisible()
})

test('page de paiement expirée : le retour l’explique et permet de réessayer', async ({
  harness,
  loginAs,
  page,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate')
  await loginAs(candidate)
  const sessionId = await goToStripe(page)

  await harness.expireStripeSession(sessionId)
  await visit(page, `${SUCCESS}?session_id=${sessionId}`)

  await expect(page.getByRole('heading', { name: 'Ce paiement a été annulé' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Écrire à l’équipe' })).toHaveAttribute(
    'href',
    /^mailto:/
  )
  await page.getByRole('link', { name: 'Réessayer le paiement' }).click()
  await expect(page).toHaveURL(/\/dashboard\/candidat\/offre$/)
  await expect(page.getByRole('button', { name: /^Payer/ })).toBeVisible()
})
