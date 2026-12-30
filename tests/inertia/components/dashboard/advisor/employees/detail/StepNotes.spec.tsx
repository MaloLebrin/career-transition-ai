import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { StepNotes } from '~/components/dashboard/advisor/employees/detail/StepNotes'
import type { Note } from '~/types/note'
import { exerciseResult } from './fixtures'

vi.mock('~/components/dashboard/NotesSection', () => ({
  default: ({ title, context, supportPlanStepId, exerciseResultId, initialNotes }: any) => (
    <section aria-label={title} data-target={`${context}:${supportPlanStepId ?? exerciseResultId}`}>
      {initialNotes.map((note: Note) => (
        <p key={note.id}>{note.content}</p>
      ))}
    </section>
  ),
}))

const note = (id: number, content: string, exerciseResultId: number | null) =>
  ({ id, content, exerciseResultId, supportPlanStepId: null }) as Note

describe('StepNotes (#219)', () => {
  test('une section par exercice, puis celle du RDV', () => {
    render(
      <StepNotes
        employeeId={5}
        stepId={10}
        results={[
          exerciseResult({ id: 1, type: 'values' }),
          exerciseResult({ id: 2, type: 'disc' }),
        ]}
        notes={[note(1, 'Sur les valeurs', 1), note(2, 'Sur le DISC', 2), note(3, 'Du RDV', null)]}
      />
    )

    const sections = screen.getAllByRole('region')
    expect(sections.map((section) => section.dataset.target)).toEqual([
      'exercise:1',
      'exercise:2',
      'step:10',
    ])
    expect(sections.map((section) => section.textContent)).toEqual([
      'Sur les valeurs',
      'Sur le DISC',
      'Du RDV',
    ])
  })

  test('sans résultat : les notes du RDV restent disponibles', () => {
    render(<StepNotes employeeId={5} stepId={10} results={[]} notes={[]} />)
    expect(screen.getByRole('region', { name: 'Notes du RDV' })).toBeInTheDocument()
  })
})
