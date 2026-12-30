import { CandidatePaymentFactory } from '#database/factories/candidate_payment_factory'
import SweepStalePaymentsJob from '#jobs/sweep_stale_payments_job'
import CandidatePayment from '#models/candidate_payment'
import { PAYMENT_STATUSES } from '#shared/constants/billing'
import { createB2cCandidate } from '#tests/support/actors'
import { restoreStripe, swapFakeStripe } from '#tests/support/fake_stripe'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('SweepStalePaymentsJob (#212)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeStripe()
    return () => restoreStripe()
  })

  test('annule un paiement ancien dont aucune session n’existe chez Stripe', async ({ assert }) => {
    const { user, employee } = await createB2cCandidate({ emailVerified: true })
    const payment = await CandidatePaymentFactory.merge({
      employeeId: employee.id,
      userId: user.id,
      organizationId: employee.organizationId,
      stripeCheckoutSessionId: null,
    }).create()
    const longAgo = DateTime.now().minus({ hours: 3 }).toSQL()
    await CandidatePayment.query()
      .where('id', payment.id)
      .update({ createdAt: longAgo, updatedAt: longAgo })

    await SweepStalePaymentsJob.dispatch({}).toQueue('default')

    await payment.refresh()
    assert.equal(payment.status, PAYMENT_STATUSES.CANCELED)
  })
})
