import type { Page } from '@playwright/test'
import { visit } from './hydration.js'

export const CHECKOUT_SUCCESS_PATH = '/dashboard/candidat/billing/success'

/** Depuis l'offre : consentements, « Payer », page Stripe simulée ; rend l'id de session. */
export async function goToStripe(page: Page): Promise<string> {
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
