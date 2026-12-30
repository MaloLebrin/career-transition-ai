import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

import { checkoutReturnStateValues } from '#shared/constants/billing'
import CheckoutSuccessPage from '../../../../../../inertia/pages/dashboard/candidat/billing/Success'
import { routerSpies, resetInertiaMock } from '../../../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../support/inertia_mock')
  return { ...inertiaMock(), Head: () => null }
})

vi.mock('../../../../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}))

describe('Checkout success page (#102)', () => {
  beforeEach(() => {
    resetInertiaMock()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  test('paiement confirmé : remerciement, liens, aucun rechargement', () => {
    render(<CheckoutSuccessPage state="paid" paymentId={12} />)

    expect(screen.getByRole('status')).toHaveTextContent('Merci, vos résultats sont débloqués')
    expect(document.querySelector('svg[data-pose="cheer"]')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Reprendre mon parcours' })).toHaveAttribute(
      'href',
      '/dashboard/candidat'
    )
    expect(screen.getByRole('link', { name: 'Voir ma synthèse' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(60_000))
    expect(routerSpies.reload).not.toHaveBeenCalled()
  })

  test('paiement en cours : explication et contact', () => {
    render(<CheckoutSuccessPage state="processing" paymentId={12} />)

    expect(screen.getByRole('status')).toHaveTextContent(/en cours de confirmation/)
    expect(document.querySelector('svg[data-pose="think"]')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Écrire à l’équipe' })).toBeInTheDocument()
  })

  test('paiement en cours : recharge la prop state, puis s’arrête après 5 essais', () => {
    render(<CheckoutSuccessPage state="processing" paymentId={12} />)

    act(() => vi.advanceTimersByTime(3000))
    expect(routerSpies.reload).toHaveBeenCalledWith({ only: ['state'] })
    act(() => vi.advanceTimersByTime(60_000))
    expect(routerSpies.reload).toHaveBeenCalledTimes(5)
  })

  test.each(checkoutReturnStateValues.filter((state) => state !== 'processing'))(
    'état %s (#212) : issue connue, jamais « en cours », aucun rechargement',
    (state) => {
      render(<CheckoutSuccessPage state={state} paymentId={12} />)

      expect(screen.getByRole('status')).not.toHaveTextContent(/en cours/)
      act(() => vi.advanceTimersByTime(60_000))
      expect(routerSpies.reload).not.toHaveBeenCalled()
    }
  )
})
