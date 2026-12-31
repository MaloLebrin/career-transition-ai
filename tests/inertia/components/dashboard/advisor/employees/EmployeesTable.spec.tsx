import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { EmployeesTable } from '../../../../../../inertia/components/dashboard/advisor/employees/EmployeesTable'
import type { Employee } from '../../../../../../inertia/types/employee'

const { mockRouterVisit, mockLinkVisit } = vi.hoisted(() => ({
  mockRouterVisit: vi.fn(),
  mockLinkVisit: vi.fn(),
}))

vi.mock('@inertiajs/react', async (importOriginal) => {
  const actual = (await importOriginal()) as object
  const Link = ({ href, onClick, children, ...props }: ComponentProps<'a'>) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault()
        onClick?.(event)
        mockLinkVisit(href)
      }}
      {...props}
    >
      {children}
    </a>
  )
  return { ...actual, Link, router: { visit: mockRouterVisit } }
})

vi.mock(
  '../../../../../../inertia/components/dashboard/advisor/home/accompaniment/AccompanimentStatusBadge',
  () => ({
    AccompanimentStatusBadge: ({ status }: { status: string }) => (
      <span data-testid="status-badge">{status}</span>
    ),
  })
)

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 1,
    organizationId: 1,
    name: 'Jean Dupont',
    email: 'jean@exemple.fr',
    currentRole: 'Développeur senior',
    targetRole: 'CTO',
    status: 'active',
    onboarded: true,
    skills: [],
    experiences: [],
    educations: [],
    exercises: [],
    plan: [
      { id: 1, completed: true, status: 'completed' },
      { id: 2, completed: false, status: 'scheduled' },
      { id: 3, completed: true, status: 'completed' },
    ],
    ...overrides,
  }
}

describe('EmployeesTable', () => {
  beforeEach(() => {
    mockRouterVisit.mockClear()
    mockLinkVisit.mockClear()
  })

  test('affiche les en-têtes de colonnes', () => {
    render(<EmployeesTable employees={[]} />)
    expect(screen.getByText('Candidat')).toBeInTheDocument()
    expect(screen.getByText('Rôle actuel')).toBeInTheDocument()
    expect(screen.getByText('Objectif')).toBeInTheDocument()
    expect(screen.getByText('Statut')).toBeInTheDocument()
    expect(screen.getByText('Progression')).toBeInTheDocument()
    expect(screen.getByText('Accompagné')).toBeInTheDocument()
  })

  test('colonne « Conseiller » pour l’admin seulement, fiches à assigner signalées (#230)', () => {
    const employees = [
      makeEmployee({ advisor: { name: 'Camille Durand', active: true } }),
      makeEmployee({ id: 2, advisor: { name: 'Alex Martin', active: false } }),
      makeEmployee({ id: 3, advisor: null }),
    ]
    const { rerender } = render(<EmployeesTable employees={employees} />)
    expect(screen.queryByText('Conseiller')).not.toBeInTheDocument()

    rerender(<EmployeesTable employees={employees} showsAdvisor />)
    expect(screen.getByText('Conseiller')).toBeInTheDocument()
    expect(screen.getByText('Camille Durand')).toBeInTheDocument()
    expect(screen.getByText('Alex Martin (inactif)')).toBeInTheDocument()
    expect(screen.getByText('Sans conseiller')).toBeInTheDocument()
  })

  test('affiche nom, email et rôle actuel du candidat', () => {
    render(<EmployeesTable employees={[makeEmployee()]} />)
    expect(screen.getByText('Jean Dupont')).toBeInTheDocument()
    expect(screen.getByText('jean@exemple.fr')).toBeInTheDocument()
    expect(screen.getByText('Développeur senior')).toBeInTheDocument()
  })

  test('affiche le targetRole quand il est défini', () => {
    render(<EmployeesTable employees={[makeEmployee({ targetRole: 'CTO' })]} />)
    expect(screen.getByText('CTO')).toBeInTheDocument()
  })

  test('affiche "—" quand targetRole est absent', () => {
    render(<EmployeesTable employees={[makeEmployee({ targetRole: undefined })]} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  test('affiche la progression correcte', () => {
    const employee = makeEmployee({
      plan: [
        { id: 1, completed: true, status: 'completed' },
        { id: 2, completed: false, status: 'scheduled' },
        { id: 3, completed: true, status: 'completed' },
      ],
    })
    render(<EmployeesTable employees={[employee]} />)
    expect(screen.getByText('2/3')).toBeInTheDocument()
  })

  test('affiche "Oui" quand le candidat est accompagné', () => {
    render(<EmployeesTable employees={[makeEmployee({ onboarded: true })]} />)
    expect(screen.getByText('Oui')).toBeInTheDocument()
  })

  test('affiche "En attente" quand le candidat n\'est pas accompagné', () => {
    render(<EmployeesTable employees={[makeEmployee({ onboarded: false })]} />)
    expect(screen.getByText('En attente')).toBeInTheDocument()
  })

  test('navigue vers la fiche au clic sur une ligne', () => {
    render(<EmployeesTable employees={[makeEmployee({ id: 42 })]} />)
    fireEvent.click(screen.getByText('Jean Dupont').closest('tr')!)
    expect(mockRouterVisit).toHaveBeenCalledWith('/dashboard/conseiller/employees/42')
  })

  test('au clavier : un seul lien par candidat, à son nom, ouvert par Entrée (#243)', async () => {
    const user = userEvent.setup()
    render(
      <EmployeesTable
        employees={[makeEmployee({ id: 42 }), makeEmployee({ id: 43, name: 'Marie Bernard' })]}
      />
    )

    await user.tab()
    const first = screen.getByRole('link', { name: 'Jean Dupont' })
    expect(first).toHaveFocus()
    expect(first).toHaveAttribute('href', '/dashboard/conseiller/employees/42')
    expect(first).toHaveClass('focus-visible:outline-2')
    await user.tab()
    expect(screen.getByRole('link', { name: 'Marie Bernard' })).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(mockLinkVisit).toHaveBeenCalledExactlyOnceWith('/dashboard/conseiller/employees/43')
    // Le clic du lien ne remonte pas à la ligne : une seule visite.
    expect(mockRouterVisit).not.toHaveBeenCalled()
  })

  test('affiche le message vide quand employees est vide et qu’un filtre est actif', () => {
    render(<EmployeesTable employees={[]} hasFilters />)
    expect(
      screen.getByText('Aucun candidat ne correspond à vos critères de recherche.')
    ).toBeInTheDocument()
  })

  test('affiche le message initial quand employees est vide sans filtre', () => {
    render(<EmployeesTable employees={[]} />)
    expect(
      screen.getByText('Aucun candidat pour le moment. Créez votre premier candidat !')
    ).toBeInTheDocument()
  })

  test('affiche une ligne par candidat', () => {
    const employees = [
      makeEmployee({ id: 1, name: 'Jean Dupont' }),
      makeEmployee({ id: 2, name: 'Marie Bernard' }),
    ]
    render(<EmployeesTable employees={employees} />)
    expect(screen.getByText('Jean Dupont')).toBeInTheDocument()
    expect(screen.getByText('Marie Bernard')).toBeInTheDocument()
  })
})
