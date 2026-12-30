import {
  CHECKOUT_RETURN_STATES,
  type CheckoutReturnState,
  DUPLICATE_PAYMENT_REVOKE_REASON,
  PAYMENT_STATUSES,
  type PaymentStatus,
} from '#shared/constants/billing'

interface LocalPayment {
  status: PaymentStatus
  isRevoked: boolean
  revokeReason: string | null
}

/**
 * État annoncé au candidat d'après la seule ligne locale (#212). Un `pending`
 * n'a pas encore d'issue connue : il est « en cours » jusqu'à la relecture de Stripe.
 */
export function returnStateOf(payment: LocalPayment): CheckoutReturnState {
  if (payment.status === PAYMENT_STATUSES.PAID) {
    if (!payment.isRevoked) return CHECKOUT_RETURN_STATES.PAID
    return payment.revokeReason === DUPLICATE_PAYMENT_REVOKE_REASON
      ? CHECKOUT_RETURN_STATES.DUPLICATE
      : CHECKOUT_RETURN_STATES.REVOKED
  }
  return payment.status === PAYMENT_STATUSES.PENDING
    ? CHECKOUT_RETURN_STATES.PROCESSING
    : payment.status
}
