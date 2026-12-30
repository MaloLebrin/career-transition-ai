import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { AccompanimentsSection } from '../../../../../../inertia/components/dashboard/advisor/home/accompaniment/AccompanimentsSection'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../support/inertia_mock')
  return inertiaMock()
})

const accompaniment = {
  employeeId: 1,
  name: 'Alice Martin',
  email: 'alice@example.com',
  status: 'active' as const,
  onboarded: true,
  targetRole: null,
  completedSteps: 0,
  totalSteps: 0,
  progressPercent: 0,
  nextAppointment: null,
}

describe('AccompanimentsSection (#176)', () => {
  test('aucune fiche : état vide, pas de lien', () => {
    render(<AccompanimentsSection accompaniments={[]} />)

    expect(screen.getByText('Aucun candidat suivi')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  test('total par défaut = fiches reçues : pas de lien', () => {
    render(<AccompanimentsSection accompaniments={[accompaniment]} />)

    expect(screen.getByText('Alice Martin')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Voir les/ })).not.toBeInTheDocument()
  })

  test('total supérieur aux fiches reçues : lien vers la liste paginée', () => {
    render(<AccompanimentsSection accompaniments={[accompaniment]} total={13} />)

    expect(screen.getByRole('link', { name: 'Voir les 13 candidats' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees?status=unarchived'
    )
  })
})
