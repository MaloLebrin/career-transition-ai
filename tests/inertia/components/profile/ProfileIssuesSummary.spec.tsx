import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { ProfileIssuesSummary } from '~/components/profile/ProfileIssuesSummary'

const dated = {
  key: 'experiences.1.startDate',
  tab: 'exp' as const,
  context: 'Analyste, Nordis',
  message: 'Indiquez la date de début.',
}

describe('ProfileIssuesSummary', () => {
  test('rien à corriger : aucune annonce', () => {
    render(<ProfileIssuesSummary issues={[]} refusal={null} onSelect={vi.fn()} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('chaque ligne mène à son champ, une erreur sans champ reste du texte', () => {
    const onSelect = vi.fn()
    const loose = { key: 'autre', tab: null, context: '', message: 'Refusé.' }
    render(<ProfileIssuesSummary issues={[dated, loose]} refusal={null} onSelect={onSelect} />)

    expect(
      screen.getByRole('alert', { name: '2 champs sont à corriger avant d’enregistrer' })
    ).toHaveTextContent('Refusé.')
    fireEvent.click(
      screen.getByRole('button', { name: 'Analyste, Nordis : Indiquez la date de début.' })
    )
    expect(onSelect).toHaveBeenCalledWith(dated)
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  test('refus sans champ', () => {
    render(<ProfileIssuesSummary issues={[]} refusal="Plafond atteint." onSelect={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Plafond atteint.')
  })
})
