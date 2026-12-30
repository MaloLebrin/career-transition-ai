import { describe, expect, test } from 'vitest'
import { DUPLICATE_PAYMENT_REVOKE_REASON } from '#shared/constants/billing'
import { returnStateOf } from '#shared/helpers/billing/checkout_return'

const payment = { isRevoked: false, revokeReason: null }

describe('returnStateOf (#212)', () => {
  test('statuts sans retrait', () => {
    expect(returnStateOf({ ...payment, status: 'paid' })).toBe('paid')
    expect(returnStateOf({ ...payment, status: 'pending' })).toBe('processing')
    expect(returnStateOf({ ...payment, status: 'failed' })).toBe('failed')
    expect(returnStateOf({ ...payment, status: 'canceled' })).toBe('canceled')
  })

  test('remboursé l’emporte sur le motif de retrait', () => {
    expect(
      returnStateOf({
        status: 'refunded',
        isRevoked: true,
        revokeReason: DUPLICATE_PAYMENT_REVOKE_REASON,
      })
    ).toBe('refunded')
  })

  test('payé mais retiré : doublon à rembourser ou retrait par l’équipe', () => {
    expect(
      returnStateOf({
        status: 'paid',
        isRevoked: true,
        revokeReason: DUPLICATE_PAYMENT_REVOKE_REASON,
      })
    ).toBe('duplicate')
    expect(returnStateOf({ status: 'paid', isRevoked: true, revokeReason: 'Autre' })).toBe(
      'revoked'
    )
  })
})
