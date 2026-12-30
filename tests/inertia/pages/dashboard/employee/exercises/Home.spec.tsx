import { describe, test, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import ExerciseHome from '../../../../../../inertia/pages/dashboard/employee/exercises/Home'
import type { Employee } from '../../../../../../inertia/types'

const { useEmployeeSpy } = vi.hoisted(() => ({ useEmployeeSpy: vi.fn() }))
const { routerPost } = vi.hoisted(() => ({ routerPost: vi.fn() }))
const { lifeCurveToolSpy } = vi.hoisted(() => ({ lifeCurveToolSpy: vi.fn() }))

vi.mock('../../../../../../inertia/hooks/use_employee', () => ({
  useEmployee: (id: unknown, initial?: Employee | null) => useEmployeeSpy(id, initial),
}))

vi.mock('@inertiajs/react', () => ({
  Head: () => null,
  router: { visit: vi.fn(), post: routerPost },
  Link: ({ href, className, children }: any) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}))

const { billingState } = vi.hoisted(() => ({
  billingState: { paymentsEnabled: true, resultsPriceCents: 4900, currency: 'eur' },
}))

vi.mock('../../../../../../inertia/hooks/use_billing', () => ({
  useBilling: () => billingState,
}))

vi.mock('../../../../../../inertia/hooks/use_auth', () => ({
  useAuth: () => ({
    user: { id: 1, role: 'employee' },
  }),
}))

vi.mock('../../../../../../inertia/hooks/use_exercises', () => ({
  useExercises: () => ({
    isAnalyzing: false,
    isSavingDraft: false,
    saveResult: vi.fn(),
    saveDraft: vi.fn(),
  }),
}))

vi.mock('../../../../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: any) => <div data-testid="layout">{children}</div>,
}))

vi.mock('../../../../../../inertia/components/ui/AppLink', () => ({
  default: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../../../../../../inertia/components/ui/Button', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../../inertia/components/ui/Button')>()),
  default: ({ children, isLoading: _l, ...rest }: any) => <button {...rest}>{children}</button>,
}))

vi.mock('../../../../../../inertia/components/exercises/MotivationTool', () => ({
  default: () => <div data-testid="tool-motivation" />,
}))
vi.mock('../../../../../../inertia/components/exercises/ValuesTool', () => ({
  default: () => <div data-testid="tool-values" />,
}))
vi.mock('../../../../../../inertia/components/exercises/PersonalityTool', () => ({
  default: () => <div data-testid="tool-personality" />,
}))
vi.mock('../../../../../../inertia/components/exercises/LifeCurveTool', () => ({
  default: (props: any) => {
    lifeCurveToolSpy(props)
    return <div data-testid="tool-life-curve" />
  },
}))
vi.mock('../../../../../../inertia/components/exercises/TargetingTool', () => ({
  default: () => <div data-testid="tool-targeting" />,
}))
vi.mock('../../../../../../inertia/components/exercises/DISCTool', () => ({
  default: () => <div data-testid="tool-disc" />,
}))
vi.mock('../../../../../../inertia/components/exercises/SkillMappingTool', () => ({
  default: () => <div data-testid="tool-skill-mapping" />,
}))
vi.mock('../../../../../../inertia/components/exercises/CircleOfControlTool', () => ({
  default: () => <div data-testid="tool-circle-of-control" />,
}))

const minimalEmployee = (): Employee =>
  ({
    id: 99,
    organizationId: 1,
    name: 'Test',
    email: 't@test.com',
    currentRole: 'Dev',
    skills: [],
    experiences: [],
    educations: [],
    status: 'active',
    onboarded: true,
    exercises: [],
    plan: [],
  }) as Employee

describe('Dashboard candidat - Exercise Home', () => {
  beforeEach(() => {
    useEmployeeSpy.mockImplementation((_id, initial) => ({
      employee: initial ?? null,
      refreshEmployee: vi.fn(),
    }))
  })

  test('passes Inertia employee to useEmployee so saveResult can run', () => {
    const employee = minimalEmployee()
    render(
      <ExerciseHome type="life_curve" employee={employee} initialDraftsByType={{}} accessGranted />
    )

    expect(useEmployeeSpy).toHaveBeenCalledWith(expect.anything(), employee)
  })

  test('affiche l’analyse IA du dernier résultat terminé de cet exercice (#221)', () => {
    const result = (id: number, type: string, date: string, qualitativeAnalysis?: string) => ({
      id,
      type,
      date,
      status: 'completed',
      duration: 1,
      data: {},
      qualitativeAnalysis,
    })
    const employee = {
      ...minimalEmployee(),
      exercises: [
        result(1, 'values', '2026-01-01', 'Ancienne analyse'),
        result(2, 'values', '2026-02-01', 'Vos valeurs **dominantes**'),
        result(3, 'motivation', '2026-03-01', 'Analyse d’un autre exercice'),
      ],
    } as unknown as Employee
    render(
      <ExerciseHome type="values" employee={employee} initialDraftsByType={{}} accessGranted />
    )

    expect(screen.getByText('Analyse IA')).toBeInTheDocument()
    expect(screen.getByText('dominantes')).toBeInTheDocument()
    expect(screen.queryByText(/Ancienne analyse|autre exercice/)).not.toBeInTheDocument()
  })

  test('sans analyse, ni bloc vide ni titre (#221)', () => {
    render(
      <ExerciseHome
        type="values"
        employee={minimalEmployee()}
        initialDraftsByType={{}}
        accessGranted
      />
    )
    expect(screen.queryByText('Analyse IA')).not.toBeInTheDocument()
  })

  test('analyse en échec : le candidat peut la relancer (#225)', () => {
    render(
      <ExerciseHome
        type="values"
        employee={minimalEmployee()}
        initialDraftsByType={{}}
        analysis={{ status: 'failed', canLaunch: true }}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Relancer l’analyse' }))

    expect(routerPost).toHaveBeenCalledWith(
      '/dashboard/candidat/exercises/values/analysis/retry',
      {},
      expect.objectContaining({ only: ['employee', 'analysis'] })
    )
  })

  test('plus de relance possible : le candidat sait quoi faire (#225)', () => {
    render(
      <ExerciseHome
        type="values"
        employee={minimalEmployee()}
        initialDraftsByType={{}}
        analysis={{ status: 'failed', canLaunch: false }}
      />
    )
    expect(screen.getByRole('alert')).toHaveTextContent(/Terminez de nouveau l’exercice/)
    expect(screen.queryByRole('button', { name: /analyse/ })).not.toBeInTheDocument()
  })

  test('aucun fournisseur IA : analyse annoncée indisponible, sans attente (#225)', () => {
    render(
      <ExerciseHome
        type="values"
        employee={minimalEmployee()}
        initialDraftsByType={{}}
        analysis={{ status: 'unavailable', canLaunch: false }}
      />
    )
    expect(screen.getByText('L’analyse IA n’est pas disponible pour le moment.')).toBeVisible()
    expect(screen.queryByText(/en cours de génération/)).not.toBeInTheDocument()
  })

  test('shows inline message and does not render tools when accessGranted=false', () => {
    render(
      <ExerciseHome
        type="motivation"
        initialDraftsByType={{}}
        accessGranted={false}
        blockedMessage="Verrouillé par l'expert"
      />
    )

    expect(screen.getByText('Accès verrouillé')).toBeInTheDocument()
    expect(screen.getByText("Verrouillé par l'expert")).toBeInTheDocument()

    expect(screen.queryByTestId('tool-motivation')).not.toBeInTheDocument()
  })

  test('verrou « payment » (#100) : exercice du forfait, CTA « Débloquer » si le paiement est activé', () => {
    render(
      <ExerciseHome
        type="disc"
        initialDraftsByType={{}}
        accessGranted={false}
        lockedReason="payment"
        blockedMessage="Cet exercice fait partie du forfait. Débloquez vos résultats pour y accéder."
        exerciseAccess={{
          accountType: 'b2c',
          unlockedExerciseSlugs: ['motivation', 'values'],
          lockedReason: 'payment',
          hasPaidAccess: false,
          freeExerciseTypes: ['motivation', 'values'],
          paymentsEnabled: true,
        }}
      />
    )

    expect(screen.getByText('Cet exercice est inclus dans le forfait')).toBeInTheDocument()
    expect(screen.getByText(/Cet exercice fait partie du forfait/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Débloquer mes résultats' })).toHaveAttribute(
      'href',
      '/dashboard/candidat/offre'
    )
    expect(screen.queryByTestId('tool-disc')).not.toBeInTheDocument()
  })

  test('verrou « payment » sans paiement activé : « bientôt disponible », pas de CTA', () => {
    billingState.paymentsEnabled = false
    render(
      <ExerciseHome
        type="disc"
        initialDraftsByType={{}}
        accessGranted={false}
        lockedReason="payment"
      />
    )

    expect(screen.getByText('Cet exercice est inclus dans le forfait')).toBeInTheDocument()
    expect(screen.getByText('Paiement bientôt disponible')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Débloquer mes résultats' })).not.toBeInTheDocument()
    billingState.paymentsEnabled = true
  })

  test('passes completed result fallback as initial draft for candidate tool hydration', async () => {
    const employee = minimalEmployee()
    const completedPayload = {
      employeeId: 99,
      type: 'life_curve',
      lastUpdated: '2026-03-01T10:00:00.000Z',
      data: {
        points: [{ year: 2024, satisfaction: 8, label: 'Test' }],
        reflection: { form: 'up', mostlySatisfied: 'yes' },
        step: 2,
      },
    }

    render(
      <ExerciseHome
        type="life_curve"
        employee={employee}
        initialDraftsByType={{ life_curve: completedPayload as any }}
        accessGranted
      />
    )

    const lastCall = lifeCurveToolSpy.mock.calls.at(-1)
    expect(lastCall).toBeDefined()

    const props = lastCall?.[0]
    const resolvedInitial = await props.initialDraftPromise
    expect(resolvedInitial).toEqual(completedPayload)
  })

  test('shows exercise progress percentage in header', () => {
    const employee = minimalEmployee()
    const { getByText } = render(
      <ExerciseHome
        type="motivation"
        employee={employee}
        initialDraftsByType={{}}
        accessGranted
        exerciseProgressPercent={62}
      />
    )

    expect(getByText(/Progression: 62%/i)).toBeInTheDocument()
  })
})
