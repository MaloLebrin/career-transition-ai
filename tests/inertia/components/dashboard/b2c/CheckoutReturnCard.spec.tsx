import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { checkoutReturnStateValues } from '#shared/constants/billing'
import { CheckoutReturnCard } from '../../../../../inertia/components/dashboard/b2c/CheckoutReturnCard'
import { CONTACT_EMAIL } from '../../../../../inertia/config/marketing'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return { ...inertiaMock(), Head: () => null }
})

const OFFER = '/dashboard/candidat/offre'

describe('CheckoutReturnCard (#212)', () => {
  test.each([
    ['failed', /n’a pas abouti/, 'Réessayer le paiement'],
    ['canceled', /a été annulé/, 'Réessayer le paiement'],
    ['incomplete', /n’est pas terminé/, 'Reprendre le paiement'],
  ] as const)('%s : message propre et retour à l’offre', (state, title, retry) => {
    render(<CheckoutReturnCard state={state} paymentId={12} />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByRole('link', { name: retry })).toHaveAttribute('href', OFFER)
  })

  test.each([
    ['processing', /en cours de confirmation/],
    ['refunded', /vous a été remboursé/],
    ['duplicate', /déjà réglé/],
    ['revoked', /n’ouvre plus l’accès/],
    ['inconsistent', /doit être vérifié/],
  ] as const)(
    '%s : écrire à l’équipe avec la référence, sans inviter à repayer',
    (state, title) => {
      render(<CheckoutReturnCard state={state} paymentId={12} />)

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
      expect(screen.getByRole('link', { name: 'Écrire à l’équipe' })).toHaveAttribute(
        'href',
        `mailto:${CONTACT_EMAIL}?subject=Paiement%20n%C2%B0%2012`
      )
      expect(screen.getByText('Référence : paiement n° 12')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Réessayer le paiement' })).toBeNull()
    }
  )

  test('chaque état a un titre distinct et deux sorties', () => {
    const titles = checkoutReturnStateValues.map((state) => {
      const { unmount } = render(<CheckoutReturnCard state={state} paymentId={12} />)
      const title = screen.getByRole('heading', { level: 1 }).textContent
      expect(screen.getAllByRole('link')).toHaveLength(2)
      unmount()
      return title
    })
    expect(new Set(titles).size).toBe(checkoutReturnStateValues.length)
  })
})
