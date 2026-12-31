/** Paiement annoncé à l'équipe par e-mail (`TeamAlertMailService`). */
export interface PaymentAlertInput {
  paymentId: number
  employeeId: number
  /** Montant réellement encaissé, en centimes. */
  amountCents: number
  discountCents: number
  currency: string
  promoCode: string | null
}
