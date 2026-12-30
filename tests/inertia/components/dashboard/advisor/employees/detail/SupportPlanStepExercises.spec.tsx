import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { SupportPlanStepExercises } from '~/components/dashboard/advisor/employees/detail/SupportPlanStepExercises'
import { planStep, unpaidAccess } from './fixtures'

describe('SupportPlanStepExercises', () => {
  test('avec résultats : lien vers le détail de l’étape', () => {
    render(<SupportPlanStepExercises employeeId="5" step={planStep()} hasResults />)
    expect(screen.getByRole('link', { name: /Voir les résultats/ })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees/5/steps/10'
    )
  })

  test('sans résultat : exercices associés, accord au pluriel', () => {
    render(
      <SupportPlanStepExercises
        employeeId="5"
        step={planStep({ associatedExercises: ['motivation', 'life_curve'] })}
        hasResults={false}
      />
    )
    expect(screen.getByText('2 exercices associés')).toBeInTheDocument()
    expect(screen.getByText('La courbe de vie')).toBeInTheDocument()
    expect(screen.getByText(/consultent uniquement les résultats/)).toBeInTheDocument()
  })

  test('particulier : signale les exercices du forfait non réglé (#218)', () => {
    const badge = 'Forfait requis pour certains exercices'
    const view = (exerciseAccess: typeof unpaidAccess) => (
      <SupportPlanStepExercises
        employeeId="5"
        step={planStep({ associatedExercises: ['MOTIVATION', 'DISC'] as never })}
        hasResults={false}
        exerciseAccess={exerciseAccess}
      />
    )
    const { rerender } = render(view(unpaidAccess))
    expect(screen.getByText(badge)).toBeInTheDocument()
    expect(screen.queryByText(/consultent uniquement les résultats/)).not.toBeInTheDocument()

    rerender(view({ ...unpaidAccess, hasPaidAccess: true }))
    expect(screen.queryByText(badge)).not.toBeInTheDocument()
  })

  test('un seul exercice : accord au singulier', () => {
    render(
      <SupportPlanStepExercises
        employeeId="5"
        step={planStep({ associatedExercises: ['targeting'] })}
        hasResults={false}
      />
    )
    expect(screen.getByText('1 exercice associé')).toBeInTheDocument()
  })

  test('aucun exercice associé', () => {
    render(<SupportPlanStepExercises employeeId="5" step={planStep()} hasResults={false} />)
    expect(screen.getByText("Pas d'exercice associé")).toBeInTheDocument()
    // #219 : la vue d'étape, donc ses notes, reste accessible sans résultat.
    expect(screen.getByRole('link', { name: /Détail et notes du RDV/ })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees/5/steps/10'
    )
  })
})
