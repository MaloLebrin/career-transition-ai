import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { EmployeeSkillsCard } from '~/components/dashboard/advisor/employees/detail/EmployeeSkillsCard'

describe('EmployeeSkillsCard', () => {
  test('nom, niveau sur 5 et jauge proportionnelle', () => {
    const { container } = render(
      <EmployeeSkillsCard
        skills={[
          { name: 'Excel', level: 4 },
          { name: 'SQL', level: 1 },
        ]}
      />
    )
    expect(screen.getByText('Expertises détectées')).toBeInTheDocument()
    expect(screen.getByText('Excel')).toBeInTheDocument()
    expect(screen.getByText('4/5')).toBeInTheDocument()
    const bars = container.querySelectorAll<HTMLElement>('.bg-emerald-500')
    expect([...bars].map((b) => b.style.width)).toEqual(['80%', '20%'])
  })
})
