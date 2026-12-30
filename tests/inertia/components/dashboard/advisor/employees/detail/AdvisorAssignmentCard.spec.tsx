import { beforeEach, describe, expect, test, vi } from 'vitest'
import { screen } from '@testing-library/react'

import { AdvisorAssignmentCard } from '~/components/dashboard/advisor/employees/detail/AdvisorAssignmentCard'
import {
  formSubmissions,
  resetInertiaMock,
  setInertiaOutcome,
  setPageProps,
} from '../../../../../support/inertia_mock'
import { renderWithUser } from '../../../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../../../support/inertia_mock')
  return inertiaMock()
})

const MEMBERS = [
  { id: 2, name: 'Camille Durand' },
  { id: 3, name: 'Alex Martin' },
]
const FOLLOWED = {
  advisorId: 2,
  advisor: { name: 'Camille Durand', active: true },
  members: MEMBERS,
}

describe('AdvisorAssignmentCard (#230)', () => {
  beforeEach(() => resetInertiaMock())

  test('confie la fiche à un collègue, le conseiller actuel n’est pas proposé', async () => {
    const { user } = renderWithUser(<AdvisorAssignmentCard employeeId="5" assignment={FOLLOWED} />)
    expect(screen.getByText('Camille Durand')).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Camille Durand' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confier' })).toBeDisabled()

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Confier ce candidat à' }),
      'Alex Martin'
    )
    await user.click(screen.getByRole('button', { name: 'Confier' }))

    expect(formSubmissions.at(-1)).toMatchObject({
      method: 'put',
      url: '/dashboard/conseiller/employees/5/advisor',
      data: { toUserId: 3 },
    })
  })

  test('signale une fiche sans conseiller, ou dont le conseiller est parti', () => {
    const { rerender } = renderWithUser(
      <AdvisorAssignmentCard
        employeeId="5"
        assignment={{ advisorId: null, advisor: null, members: MEMBERS }}
      />
    )
    expect(screen.getByText(/Aucun conseiller ne suit ce candidat/)).toBeInTheDocument()

    rerender(
      <AdvisorAssignmentCard
        employeeId="5"
        assignment={{ ...FOLLOWED, advisor: { name: 'Camille Durand', active: false } }}
      />
    )
    expect(screen.getByText(/Camille Durand n’a plus accès/)).toBeInTheDocument()
  })

  test('un refus du serveur s’affiche et garde la sélection', async () => {
    setInertiaOutcome('success')
    setPageProps({ flash: { error: 'Ce membre ne peut pas reprendre ces candidats.' } })
    const { user } = renderWithUser(<AdvisorAssignmentCard employeeId="5" assignment={FOLLOWED} />)

    const select = screen.getByRole('combobox', { name: 'Confier ce candidat à' })
    await user.selectOptions(select, 'Alex Martin')
    await user.click(screen.getByRole('button', { name: 'Confier' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Ce membre ne peut pas reprendre')
    expect(select).toHaveValue('3')
  })
})
