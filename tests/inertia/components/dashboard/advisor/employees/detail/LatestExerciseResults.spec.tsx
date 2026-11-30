import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { LatestExerciseResults } from '~/components/dashboard/advisor/employees/detail/LatestExerciseResults'
import { exerciseResult } from './fixtures'

describe('LatestExerciseResults', () => {
  test('aucun exercice réalisé : message dédié', () => {
    render(<LatestExerciseResults employeeId="5" results={[]} />)
    expect(screen.getByText(/Aucun exercice réalisé/)).toBeInTheDocument()
  })

  test('le plus récent par type, avec lien et date', () => {
    render(
      <LatestExerciseResults
        employeeId="5"
        results={[
          exerciseResult({ id: 1, type: 'VALUES' as never, date: '2024-02-01' }),
          exerciseResult({ id: 2, type: 'values', date: '2024-03-15' }),
          exerciseResult({ id: 3, type: 'disc', date: null as never }),
        ]}
      />
    )
    const links = screen.getAllByRole('link')
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/dashboard/conseiller/employees/5/exercises/results/values',
      '/dashboard/conseiller/employees/5/exercises/results/disc',
    ])
    expect(links[0]).toHaveTextContent('15 mars 2024')
    expect(links[1]).toHaveTextContent('Complété le —')
  })
})
