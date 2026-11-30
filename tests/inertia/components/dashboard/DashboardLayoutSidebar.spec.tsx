import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import DashboardLayout from '../../../../inertia/components/dashboard/DashboardLayout'

/**
 * #69 — la sidebar s'affiche aussi pour le super admin (liens de supervision),
 * jamais pour un candidat.
 */
const { authState, sidebarProps } = vi.hoisted(() => ({
  authState: { role: 'advisor' as string },
  sidebarProps: [] as Array<{ showSuperAdminLinks?: boolean }>,
}))

vi.mock('../../../../inertia/hooks/use_auth', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'User', role: authState.role },
    logout: vi.fn(),
  }),
}))

vi.mock('../../../../inertia/components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('../../../../inertia/components/dashboard/AdvisorSidebar', () => ({
  AdvisorSidebar: (props: { showSuperAdminLinks?: boolean }) => {
    sidebarProps.push(props)
    return <nav aria-label="sidebar" />
  },
}))

vi.mock('../../../../inertia/components/dashboard/CandidateSidebar', () => ({
  CandidateSidebar: () => <nav aria-label="menu candidat" />,
}))

vi.mock('@adonisjs/transmit-client', () => ({
  Transmit: vi.fn().mockImplementation(() => ({
    close: vi.fn(),
    subscription: vi.fn().mockReturnValue({
      create: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      onMessage: vi.fn().mockReturnValue(() => {}),
    }),
  })),
}))

describe('DashboardLayout — sidebar selon le rôle', () => {
  beforeEach(() => {
    sidebarProps.length = 0
  })

  test('affiche la sidebar avec les liens super admin pour le super admin', () => {
    authState.role = 'super_admin'
    render(<DashboardLayout>contenu</DashboardLayout>)

    expect(screen.getByRole('navigation', { name: 'sidebar' })).toBeInTheDocument()
    expect(sidebarProps.at(-1)?.showSuperAdminLinks).toBe(true)
  })

  test('réserve au menu une colonne de largeur fixe (libellés longs non tronqués)', () => {
    authState.role = 'super_admin'
    render(<DashboardLayout>contenu</DashboardLayout>)

    const grid = screen.getByRole('navigation', { name: 'sidebar' }).parentElement
    expect(grid).toHaveClass('lg:grid-cols-[17rem_minmax(0,1fr)]')
    expect(grid).not.toHaveClass('lg:grid-cols-6')
    // Décalage dans la marge gauche du conteneur sur grand écran.
    expect(grid?.className).toContain('xl:ml-[calc(-1_*_clamp(0rem,(100vw_-_80rem)/2,5rem))]')
  })

  test('affiche la sidebar conseiller pour un advisor', () => {
    authState.role = 'advisor'
    render(<DashboardLayout>contenu</DashboardLayout>)

    expect(screen.getByRole('navigation', { name: 'sidebar' })).toBeInTheDocument()
    expect(sidebarProps.at(-1)?.showSuperAdminLinks).toBe(false)
  })

  test("n'affiche pas de sidebar pour un candidat", () => {
    authState.role = 'employee'
    render(<DashboardLayout>contenu</DashboardLayout>)

    expect(screen.queryByRole('navigation', { name: 'sidebar' })).not.toBeInTheDocument()
    expect(screen.getByText('contenu')).toBeInTheDocument()
  })

  test('candidateSidebar affiche le menu candidat, jamais pour un conseiller', () => {
    authState.role = 'employee'
    const { unmount } = render(<DashboardLayout candidateSidebar>contenu</DashboardLayout>)
    expect(screen.getByRole('navigation', { name: 'menu candidat' })).toBeInTheDocument()
    expect(screen.getByText('contenu')).toBeInTheDocument()
    unmount()

    authState.role = 'advisor'
    render(<DashboardLayout candidateSidebar>contenu</DashboardLayout>)
    expect(screen.queryByRole('navigation', { name: 'menu candidat' })).not.toBeInTheDocument()
  })

  test('hideSidebar masque la sidebar, même pour le super admin', () => {
    authState.role = 'super_admin'
    render(<DashboardLayout hideSidebar>contenu</DashboardLayout>)

    expect(screen.queryByRole('navigation', { name: 'sidebar' })).not.toBeInTheDocument()
  })
})

describe('DashboardLayout — page qui casse (#178)', () => {
  test('le menu reste affiché, la page est remplacée par une carte d’erreur', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    authState.role = 'advisor'
    function Broken(): never {
      throw new Error('rendu cassé')
    }

    render(
      <DashboardLayout>
        <Broken />
      </DashboardLayout>
    )

    expect(screen.getByRole('navigation', { name: 'sidebar' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Cette page n’a pas pu s’afficher')
    consoleError.mockRestore()
  })
})
