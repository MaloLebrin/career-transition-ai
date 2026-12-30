import { describe, test, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import ExerciseList from '../../../../../../inertia/pages/dashboard/employee/exercises/List'
import type { ExerciseListEntry } from '../../../../../../shared/constants/exercises'

vi.mock('@inertiajs/react', () => ({
  Head: () => null,
  router: { visit: vi.fn() },
  // Some nested UI components may rely on Link existing.
  Link: ({ href, className, children }: any) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}))

vi.mock('../../../../../../inertia/hooks/use_auth', () => ({
  useAuth: () => ({
    user: { id: 1, role: 'employee' },
  }),
}))

vi.mock('../../../../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: any) => <div data-testid="layout">{children}</div>,
}))

vi.mock('../../../../../../inertia/components/ui/AppLink', () => ({
  default: ({ href, children, ...rest }: any) => (
    <a href={href} data-testid="app-link" {...rest}>
      {children}
    </a>
  ),
}))

const mockExercises: ExerciseListEntry[] = [
  {
    slug: 'motivation',
    title: 'Analyse Motivations',
    description: 'Comparez vos leviers.',
  },
  {
    slug: 'values',
    title: 'Recherche de Valeurs',
    description: 'Identifiez vos valeurs.',
  },
]

describe('Dashboard candidat - Exercise list', () => {
  test('links only to unlocked exercises, and shows locked label otherwise', () => {
    render(<ExerciseList exercises={mockExercises} unlockedExerciseSlugs={['motivation']} />)

    expect(screen.getByText('Tous les exercices')).toBeInTheDocument()

    const unlockedLink = screen.getByRole('link', {
      name: /Analyse Motivations/i,
    })
    expect(unlockedLink).toHaveAttribute('href', '/dashboard/candidat/exercises/motivation')

    // Locked exercise should not be wrapped into a link.
    expect(screen.queryByRole('link', { name: /Recherche de Valeurs/i })).not.toBeInTheDocument()

    expect(screen.getByText('Verrouillé')).toBeInTheDocument()
  })

  test('shows a "Complété" badge for completed exercises', () => {
    render(
      <ExerciseList
        exercises={mockExercises}
        unlockedExerciseSlugs={['motivation', 'values']}
        completedExerciseSlugs={['motivation']}
      />
    )

    expect(screen.getByText('Complété')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Voir le résultat : Analyse Motivations' })
    ).toHaveAttribute('href', '/dashboard/candidat/exercises/motivation/result')
    expect(screen.getAllByRole('link', { name: /Voir le résultat/ })).toHaveLength(1)
  })

  test('B2C (#100) : badge « Gratuit », carte du forfait verrouillée avec CTA « Débloquer »', () => {
    render(
      <ExerciseList
        exercises={[...mockExercises, { slug: 'disc', title: 'Profil DISC', description: 'DISC.' }]}
        unlockedExerciseSlugs={['motivation', 'values']}
        lockedReason="payment"
        accountType="b2c"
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

    expect(screen.getAllByText('Gratuit')).toHaveLength(2)
    expect(screen.getByText(/Les exercices offerts sont en tête de liste/)).toBeInTheDocument()
    expect(screen.queryByText('Verrouillé')).not.toBeInTheDocument()
    expect(screen.getByText('Inclus dans le forfait')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Débloquer : Profil DISC' })).toHaveAttribute(
      'href',
      '/dashboard/candidat/offre'
    )
    expect(screen.queryByRole('link', { name: /^Profil DISC/ })).not.toBeInTheDocument()
  })

  test('B2C payé : les exercices du forfait sont cliquables et marqués « Inclus »', () => {
    render(
      <ExerciseList
        exercises={[...mockExercises, { slug: 'disc', title: 'Profil DISC', description: 'DISC.' }]}
        exerciseAccess={{
          accountType: 'b2c',
          unlockedExerciseSlugs: ['motivation', 'values', 'disc'],
          lockedReason: 'payment',
          hasPaidAccess: true,
          freeExerciseTypes: ['motivation', 'values'],
          paymentsEnabled: true,
        }}
      />
    )

    expect(screen.getByRole('link', { name: /Profil DISC/ })).toHaveAttribute(
      'href',
      '/dashboard/candidat/exercises/disc'
    )
    expect(screen.getByText('Inclus dans le forfait')).toBeInTheDocument()
    expect(screen.queryByText('Débloquer')).not.toBeInTheDocument()
  })
})
