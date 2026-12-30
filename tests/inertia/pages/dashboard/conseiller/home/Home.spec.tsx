import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import ConseillerHome from '../../../../../../inertia/pages/dashboard/conseiller/home/Home'
import { resetInertiaMock, setPageProps } from '../../../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../support/inertia_mock')
  return inertiaMock()
})

vi.mock('../../../../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}))

const accompaniment = {
  employeeId: 1,
  name: 'Alice Martin',
  email: 'alice@example.com',
  status: 'active' as const,
  onboarded: true,
  targetRole: 'Lead Dev',
  completedSteps: 1,
  totalSteps: 2,
  progressPercent: 50,
  nextAppointment: null,
}

function homeProps(accompanimentsTotal: number) {
  return {
    stats: { totalActive: 1, pendingOnboarding: 0, upcomingCount: 0, completedStepsThisMonth: 0 },
    accompaniments: [accompaniment],
    accompanimentsTotal,
    upcomingAppointments: [],
  }
}

describe('Page conseiller/home/Home (#176)', () => {
  afterEach(() => resetInertiaMock())

  test('transmet accompanimentsTotal : lien « Voir les N candidats » si l’accueil est borné', () => {
    setPageProps(homeProps(30))
    render(<ConseillerHome />)

    expect(screen.getByTestId('layout')).toBeInTheDocument()
    expect(screen.getByText('Alice Martin')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir les 30 candidats' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees?status=unarchived'
    )
  })

  test('toutes les fiches reçues : pas de lien', () => {
    setPageProps(homeProps(1))
    render(<ConseillerHome />)

    expect(screen.queryByRole('link', { name: /Voir les/ })).not.toBeInTheDocument()
  })
})
