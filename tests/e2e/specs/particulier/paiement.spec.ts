import { expect, test } from '../../fixtures.js'
import { CHECKOUT_SUCCESS_PATH, goToStripe } from '../../pages/checkout.js'
import { visit } from '../../pages/hydration.js'

/** Retour de Stripe après l'achat du forfait (#102, #212). Stripe est simulé. */

test('paiement confirmé au retour : les résultats sont débloqués', async ({
  harness,
  loginAs,
  page,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate')
  await loginAs(candidate)
  const sessionId = await goToStripe(page)

  await harness.payStripeSession(sessionId)
  await visit(page, `${CHECKOUT_SUCCESS_PATH}?session_id=${sessionId}`)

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
  await visit(page, `${CHECKOUT_SUCCESS_PATH}?session_id=${sessionId}`)

  await expect(page.getByRole('heading', { name: 'Ce paiement a été annulé' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Écrire à l’équipe' })).toHaveAttribute(
    'href',
    /^mailto:/
  )
  await page.getByRole('link', { name: 'Réessayer le paiement' }).click()
  await expect(page).toHaveURL(/\/dashboard\/candidat\/offre$/)
  await expect(page.getByRole('button', { name: /^Payer/ })).toBeVisible()
})

test('paiement différé : l’accès attend l’encaissement, puis s’ouvre au message de Stripe', async ({
  harness,
  loginAs,
  page,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate')
  await loginAs(candidate)
  const sessionId = await goToStripe(page)
  const back = `${CHECKOUT_SUCCESS_PATH}?session_id=${sessionId}`
  const locked = page.getByRole('link', { name: /^Débloquer : / }).first()

  await harness.completeStripeSessionUnpaid(sessionId)
  await harness.stripeWebhook('checkout.session.completed', {
    id: sessionId,
    payment_status: 'unpaid',
  })
  await visit(page, back)
  await expect(
    page.getByRole('heading', { name: 'Votre paiement est en cours de confirmation' })
  ).toBeVisible()
  await visit(page, '/dashboard/candidat')
  await expect(locked).toBeVisible()

  await harness.payStripeSession(sessionId)
  await harness.stripeWebhook('checkout.session.async_payment_succeeded', {
    id: sessionId,
    payment_status: 'paid',
  })
  await visit(page, '/dashboard/candidat')
  await expect(page.getByRole('list', { name: 'Vos exercices' })).toBeVisible()
  await expect(locked).toHaveCount(0)
})

test('remboursement partiel : accès conservé ; remboursement total : accès retiré', async ({
  harness,
  loginAs,
  page,
}) => {
  const { candidate } = await harness.scenario('b2c-candidate')
  await loginAs(candidate)
  const sessionId = await goToStripe(page)
  const { paymentIntentId } = await harness.payStripeSession(sessionId)
  const back = `${CHECKOUT_SUCCESS_PATH}?session_id=${sessionId}`
  await visit(page, back)
  await expect(
    page.getByRole('heading', { name: 'Merci, vos résultats sont débloqués' })
  ).toBeVisible()

  const charge = { payment_intent: paymentIntentId, amount: 4900 }
  const locked = page.getByRole('link', { name: /^Débloquer : / }).first()
  await harness.stripeWebhook('charge.refunded', {
    ...charge,
    amount_refunded: 1000,
    refunded: false,
  })
  await visit(page, '/dashboard/candidat')
  await expect(page.getByRole('list', { name: 'Vos exercices' })).toBeVisible()
  await expect(locked).toHaveCount(0)

  await harness.stripeWebhook('charge.refunded', {
    ...charge,
    amount_refunded: 4900,
    refunded: true,
  })
  await visit(page, '/dashboard/candidat')
  await expect(locked).toBeVisible()
})
