import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { AdvisorNotesField } from '~/components/dashboard/advisor/employees/detail/AdvisorNotesField'
import { resetInertiaMock, routerSpies } from '../../../../../support/inertia_mock'
import { renderWithUser } from '../../../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../../support/inertia_mock')
  return inertiaMock()
})

describe('AdvisorNotesField', () => {
  beforeEach(() => resetInertiaMock())

  test('enregistre les notes à la perte de focus', async () => {
    const { user } = renderWithUser(<AdvisorNotesField employeeId="5" defaultValue="Suivi" />)
    await user.type(screen.getByDisplayValue('Suivi'), ' hebdo')
    expect(routerSpies.put).not.toHaveBeenCalled()
    await user.tab()
    expect(routerSpies.put).toHaveBeenCalledWith('/dashboard/conseiller/employees/5', {
      advisorNotes: 'Suivi hebdo',
    })
  })

  test('sans notes : champ vide', () => {
    renderWithUser(<AdvisorNotesField employeeId="5" defaultValue={null} />)
    expect(screen.getByRole('textbox')).toHaveValue('')
  })

  test('le champ porte le nom de son titre (#245)', () => {
    renderWithUser(<AdvisorNotesField employeeId="5" />)
    expect(screen.getByRole('textbox', { name: "Notes d'accompagnement" })).toBeInTheDocument()
  })
})
