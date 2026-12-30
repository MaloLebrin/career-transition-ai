import { describe, test, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { unpaidAccess } from '../../../components/dashboard/advisor/employees/detail/fixtures'
import StepDetail from '../../../../../inertia/pages/dashboard/candidat/StepDetail'
import { useAuth } from '../../../../../inertia/hooks/use_auth'

vi.mock('@inertiajs/react', async (importOriginal) => {
  const actual = (await importOriginal()) as object
  return {
    ...actual,
    Head: () => null,
    router: { visit: vi.fn() },
  }
})

vi.mock('../../../../../inertia/hooks/use_auth', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../../../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}))

vi.mock('../../../../../inertia/components/ui/Breadcrumb', () => ({
  default: () => <nav data-testid="breadcrumb" />,
}))

vi.mock('../../../../../inertia/components/ui/Badge', () => ({
  default: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}))

vi.mock('../../../../../inertia/components/ui/AppLink', () => ({
  default: ({ href, children, ...rest }: any) => (
    <a href={href} data-testid="app-link" {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../../../../../inertia/components/exercises/ExerciseResultVisualization', () => ({
  default: () => <div data-testid="result-vis" />,
}))

function setAuthUser(user: any) {
  vi.mocked(useAuth).mockReturnValue({ user } as any)
}

const stepBase = {
  id: 1,
  sortOrder: 0,
  completed: false,
  scheduledAt: '2026-03-18T10:00:00.000Z',
  instructions: 'Préparez vos questions',
  locationOrLink: 'Bureau Paris',
  associatedExercises: [],
}

describe('Dashboard candidat StepDetail page', () => {
  beforeEach(async () => {
    const inertia = await import('@inertiajs/react')
    ;(inertia.router.visit as any).mockClear()
  })

  test('renders layout even when unauthenticated', async () => {
    setAuthUser(null)
    render(<StepDetail step={stepBase as any} results={[]} />)
    const inertia = await import('@inertiajs/react')
    expect(inertia.router.visit).not.toHaveBeenCalled()
    expect(screen.getByTestId('layout')).toBeInTheDocument()
  })

  test('renders session info including locationOrLink as text', () => {
    setAuthUser({ id: 1, role: 'employee' })
    render(<StepDetail step={stepBase as any} results={[]} />)
    expect(screen.getByText('Lieu / Lien')).toBeInTheDocument()
    expect(screen.getByText('Bureau Paris')).toBeInTheDocument()
  })

  test('renders associated exercises as links when step is unlocked', () => {
    setAuthUser({ id: 1, role: 'employee' })
    render(
      <StepDetail
        step={
          {
            ...stepBase,
            isLocked: false,
            associatedExercises: ['motivation'],
          } as any
        }
        results={[]}
      />
    )

    const link = screen.getByRole('link', { name: /Analyse Motivations/i })
    expect(link).toHaveAttribute('href', '/dashboard/candidat/exercises/motivation')
  })

  test('résultat verrouillé (#101) : mention « réservé au forfait », sans visualisation', () => {
    setAuthUser({ id: 1, role: 'employee' })
    render(
      <StepDetail
        step={{ ...stepBase, associatedExercises: ['disc'] } as any}
        results={[
          {
            id: 9,
            type: 'disc',
            date: '2026-03-18T10:00:00.000Z',
            duration: 120,
            data: {},
            locked: true,
          } as any,
        ]}
      />
    )

    expect(screen.getByRole('status')).toHaveTextContent('Résultat réservé au forfait.')
    expect(screen.queryByTestId('result-vis')).not.toBeInTheDocument()
  })

  test('particulier sans forfait : exercice payant annoncé, sans lien (#218)', () => {
    setAuthUser({ id: 1, role: 'candidate' })
    const step = { ...stepBase, isLocked: false, associatedExercises: ['MOTIVATION', 'DISC'] }
    const { rerender } = render(
      <StepDetail step={step as any} results={[]} exerciseAccess={unpaidAccess} />
    )
    const hrefs = () =>
      screen.queryAllByTestId('app-link').map((link) => link.getAttribute('href') ?? '')
    expect(hrefs().some((href) => href.endsWith('/motivation'))).toBe(true)
    expect(hrefs().some((href) => href.endsWith('/disc'))).toBe(false)
    expect(screen.getByText(/inclus dans le forfait/)).toBeInTheDocument()

    rerender(
      <StepDetail
        step={step as any}
        results={[]}
        exerciseAccess={{ ...unpaidAccess, hasPaidAccess: true }}
      />
    )
    expect(hrefs().some((href) => href.endsWith('/disc'))).toBe(true)
  })
})
