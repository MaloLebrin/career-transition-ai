import { beforeEach, describe, test, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import Pricing from '../../../inertia/pages/Pricing'
import { resetInertiaMock, setPageProps } from '../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../support/inertia_mock')
  return inertiaMock()
})

const SIGNED_IN = {
  user: { id: 1, name: 'Camille Martin', email: 'camille@example.com', role: 'employee' },
}

describe('Pricing page (forfait particuliers)', () => {
  beforeEach(() => resetInertiaMock())

  test('forfait TTC de la prop billing, FAQ, CTA d’inscription si ouverte', () => {
    setPageProps({
      b2cRegistrationEnabled: true,
      billing: { paymentsEnabled: false, resultsPriceCents: 5900, currency: 'eur' },
    })
    render(<Pricing />)

    expect(
      screen.getByRole('heading', { level: 1, name: /Un forfait unique, réglé une fois/ })
    ).toBeInTheDocument()
    const card = screen.getByRole('group', { name: 'Forfait particuliers' })
    expect(card).toHaveTextContent('59 €')
    expect(card).toHaveTextContent('TTC')
    expect(screen.getByText('Questions fréquentes')).toBeInTheDocument()
    expect(screen.getByText('Le forfait est-il un abonnement ?').closest('details')).not.toBeNull()
    expect(screen.getByRole('table', { name: /avec le forfait/ })).toBeInTheDocument()
    for (const cta of screen.getAllByRole('link', { name: 'Commencer gratuitement' })) {
      expect(cta).toHaveAttribute('href', '/inscription')
    }
  })

  test('renvoie vers la grille tarifaire des cabinets', () => {
    render(<Pricing />)

    expect(screen.getByRole('link', { name: 'Voir les tarifs cabinets' })).toHaveAttribute(
      'href',
      '/cabinets/tarifs'
    )
  })

  test('inscription fermée : liste d’attente, prix par défaut', () => {
    setPageProps({ b2cRegistrationEnabled: false })
    render(<Pricing />)

    expect(screen.queryByRole('link', { name: 'Commencer gratuitement' })).not.toBeInTheDocument()
    const waitlist = screen.getAllByRole('link', { name: 'Être prévenu de l’ouverture' })
    expect(waitlist.map((link) => link.getAttribute('href'))).toContain('#contact')
    expect(screen.getByRole('button', { name: 'Me prévenir' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Forfait particuliers' })).toHaveTextContent('49 €')
  })

  test.each([true, false])(
    'connecté : « Mon espace », ni inscription ni liste d’attente (inscription ouverte : %s)',
    (b2cRegistrationEnabled) => {
      setPageProps({ ...SIGNED_IN, b2cRegistrationEnabled })
      const { container } = render(<Pricing />)

      const main = within(screen.getByRole('main'))
      const space = main.getAllByRole('link', { name: 'Mon espace' })
      expect(space.map((link) => link.getAttribute('href'))).toEqual(['/dashboard', '/dashboard'])
      expect(screen.queryByRole('link', { name: 'Commencer gratuitement' })).toBeNull()
      expect(screen.queryByRole('link', { name: 'Être prévenu de l’ouverture' })).toBeNull()
      expect(container.querySelector('#contact')).toBeNull()
    }
  )
})
