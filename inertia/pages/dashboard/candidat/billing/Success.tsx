import { router } from '@inertiajs/react'
import { useEffect } from 'react'
import { CHECKOUT_RETURN_STATES, type CheckoutReturnState } from '#shared/constants/billing'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { CheckoutReturnCard } from '~/components/dashboard/b2c/CheckoutReturnCard'

interface SuccessPageProps {
  /** Issue du paiement à la réconciliation (#212). */
  state: CheckoutReturnState
  paymentId: number
}

/** Nombre maximal de rechargements de la prop `state` en attendant la confirmation. */
export const PAYMENT_POLL_MAX_ATTEMPTS = 5
const PAYMENT_POLL_INTERVAL_MS = 3000

/** Retour de Stripe Checkout (#102). Seul un paiement en cours est relu. */
export default function CheckoutSuccessPage({ state, paymentId }: SuccessPageProps) {
  useEffect(() => {
    if (state !== CHECKOUT_RETURN_STATES.PROCESSING) return
    let attempts = 0
    const timer = setInterval(() => {
      attempts += 1
      router.reload({ only: ['state'] })
      if (attempts >= PAYMENT_POLL_MAX_ATTEMPTS) clearInterval(timer)
    }, PAYMENT_POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [state])

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-2xl animate-fade-in">
        <CheckoutReturnCard state={state} paymentId={paymentId} />
      </div>
    </DashboardLayout>
  )
}
