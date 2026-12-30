import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { OrganizationRowActions } from '../../../../../inertia/components/dashboard/admin/OrganizationRowActions'
import { resetInertiaMock, routerSpies } from '../../../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

const ORGANIZATION = {
  id: 7,
  name: 'Cabinet Horizon',
  slug: 'horizon',
  ownerId: 11,
  usersCount: 3,
  employeesCount: 12,
  createdAt: null,
}

describe('OrganizationRowActions (#229)', () => {
  beforeEach(() => resetInertiaMock())

  test('avec propriétaire : les deux actions visent son compte', async () => {
    const user = userEvent.setup()
    render(<OrganizationRowActions organization={ORGANIZATION} onDelete={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Impersonation' }))
    await user.click(screen.getByRole('button', { name: 'Envoyer un lien de réinitialisation' }))
    expect(routerSpies.post.mock.calls.map(([url]) => url)).toEqual([
      '/auth/impersonate/11',
      '/auth/reset-password/11',
    ])
    expect(screen.queryByText('Aucun administrateur actif')).not.toBeInTheDocument()
  })

  test('sans propriétaire ni compte : le dit, seule la suppression reste possible', async () => {
    const onDelete = vi.fn()
    const user = userEvent.setup()
    render(
      <OrganizationRowActions
        organization={{ ...ORGANIZATION, ownerId: null, usersCount: 0 }}
        onDelete={onDelete}
      />
    )
    expect(screen.getByText('Aucun administrateur actif')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Supprimer' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
  })
})
