import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'

import EmployeeHome from '../../../../inertia/components/dashboard/EmployeeHome'
import type { EmployeeData } from '../../../../inertia/types/employee'
import { makeEmployee } from '../../support/factories'

describe('EmployeeHome roadmap', () => {
  test('étape validée seulement si le serveur le dit : un brouillon à 100 % reste à finir (#219)', () => {
    const employee: EmployeeData = {
      id: 1,
      organizationId: 1,
      userId: 1,
      name: 'Hubert Test',
      email: 'h@example.com',
      currentRole: 'Dev',
      targetRole: 'Lead',
      summary: null,
      advisorNotes: null,
      status: 'active',
      onboarded: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      skills: [],
      exercises: [
        {
          id: 1,
          employeeId: 1,
          type: 'life_curve',
          status: 'draft',
          date: '2026-01-01T00:00:00.000Z',
          duration: 10,
          progressPercent: 100,
          quantitativeScore: null,
          qualitativeAnalysis: null,
          data: {},
        },
      ],
      experiences: [],
      educations: [],
      plan: [
        {
          id: 10,
          completed: false,
          isLocked: false,
          associatedExercises: ['LIFE_CURVE'],
          sortOrder: 0,
        },
      ],
    }

    render(
      <EmployeeHome
        employee={employee}
        completedExercises={0}
        totalExercises={1}
        exerciseCompletionPercent={0}
        exerciseProgressByType={{ life_curve: 100 }}
      />
    )

    expect(screen.getByRole('link', { name: /life curve|courbe de vie/i })).toHaveAttribute(
      'href',
      '/dashboard/candidat/exercises/life_curve'
    )
    expect(screen.queryByRole('link', { name: /voir le résultat/i })).not.toBeInTheDocument()
  })
})

describe('EmployeeHome — contenu', () => {
  const baseProps = {
    completedExercises: 3,
    totalExercises: 8,
    exerciseCompletionPercent: 38,
    exerciseProgressByType: {},
  }

  test('affiche un loader sans accompagné', () => {
    const { container } = render(
      <EmployeeHome {...baseProps} employee={null as unknown as EmployeeData} />
    )
    expect(container.querySelector('.animate-spin')).toBeInTheDocument()
  })

  test('aucun exercice accessible : un message, ni pourcentage ni barre (#219)', () => {
    render(
      <EmployeeHome
        {...baseProps}
        completedExercises={0}
        totalExercises={0}
        exerciseCompletionPercent={0}
        employee={makeEmployee()}
      />
    )
    expect(screen.getByText(/Aucun exercice ouvert pour le moment/)).toBeInTheDocument()
    expect(screen.queryByText(/Progression exercices/)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('progressbar', { name: 'Progression des exercices' })
    ).not.toBeInTheDocument()
  })

  test('salue par le prénom, affiche la cible, la progression, les conseils et 5 compétences max', () => {
    render(
      <EmployeeHome
        {...baseProps}
        employee={makeEmployee({
          name: 'Camille Martin',
          targetRole: 'UX designer',
          advisorNotes: 'Mets en avant ta reconversion',
          skills: Array.from({ length: 6 }, (_, i) => ({
            id: i,
            name: `Compétence ${i + 1}`,
            category: null,
            level: (i % 5) + 1,
          })),
        })}
      />
    )

    expect(screen.getByRole('heading', { name: /Hello, Camille/ })).toBeInTheDocument()
    // Sa propre couleur claire, sinon la règle globale des titres le noircit sur le bandeau.
    expect(screen.getByRole('heading', { name: /Hello, Camille/ })).toHaveClass('text-on-ink')
    // Libellé encre sur fond blanc : il était blanc sur blanc.
    expect(screen.getByRole('button', { name: 'Ma synthèse' })).toHaveClass('text-ink')
    expect(screen.getByRole('button', { name: 'Ma synthèse' })).not.toHaveClass('text-white')
    expect(screen.getByText('UX designer')).toBeInTheDocument()
    const companions = document.querySelectorAll('svg[data-pose]')
    expect(companions).toHaveLength(1)
    expect(companions[0]).toHaveAttribute('data-pose', 'wave')
    expect(companions[0]).toHaveAttribute('data-tone', 'inverse')
    expect(screen.getByText(/Progression exercices: 38% \(3\/\s*8\)/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Progression des exercices' })).toHaveAttribute(
      'aria-valuenow',
      '38'
    )
    // Les notes du conseiller ne sont jamais montrées au candidat.
    expect(screen.queryByText('Conseils Expert')).not.toBeInTheDocument()
    expect(screen.queryByText(/Mets en avant ta reconversion/)).not.toBeInTheDocument()
    expect(screen.getByText('Compétence 5')).toBeInTheDocument()
    expect(screen.queryByText('Compétence 6')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Voir tous les exercices/ })).toHaveAttribute(
      'href',
      '/dashboard/candidat/exercises'
    )
    expect(screen.getByRole('link', { name: /Mon Profil Vitaminé/ })).toHaveAttribute(
      'href',
      '/dashboard/candidat/profile'
    )
    // #70 : la synthèse partagée est accessible depuis l'accueil.
    expect(screen.getByRole('link', { name: /Ma synthèse/ })).toHaveAttribute(
      'href',
      '/dashboard/candidat/synthesis'
    )
  })
})
