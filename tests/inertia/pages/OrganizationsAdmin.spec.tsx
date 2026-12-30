import { describe, test, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import OrganizationsAdmin from '../../../inertia/pages/dashboard/admin/organizations/Index'

vi.mock('../../../inertia/hooks/use_auth', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Super Admin', role: 'super_admin' as const },
  }),
}))

vi.mock('../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

const PAGE = {
  pagination: { page: 1, pageSize: 25, total: 1, lastPage: 1 },
  filters: { search: '', minEmployees: '' as const },
}

const { postMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
}))

vi.mock('@inertiajs/react', async (importOriginal) => {
  const actual = await importOriginal<any>()
  const React = await import('react')

  /**
   * useForm posts via @inertiajs/core router, not react's router — mock useForm so
   * CreateOrganizationModal exercises real UI while submit hits postMock.
   */
  function useFormMock(initial: Record<string, unknown>) {
    const [data, setDataState] = React.useState(() => ({ ...initial }))
    const dataRef = React.useRef(data)
    const transformRef = React.useRef<(d: Record<string, unknown>) => Record<string, unknown>>(
      (d) => d
    )

    React.useEffect(() => {
      dataRef.current = data
    }, [data])

    const setData = React.useCallback((key: string, value: unknown) => {
      setDataState((prev) => {
        const next = { ...prev, [key]: value }
        dataRef.current = next
        return next
      })
    }, [])

    const reset = React.useCallback(() => {
      const next = { ...initial }
      setDataState(next)
      dataRef.current = next
    }, [initial])

    const transform = React.useCallback(
      (cb: (d: Record<string, unknown>) => Record<string, unknown>) => {
        transformRef.current = cb
      },
      []
    )

    const post = React.useCallback((url: string, options: Record<string, unknown> = {}) => {
      const transformed = transformRef.current({ ...dataRef.current })
      postMock(url, transformed, options)
    }, [])

    return {
      data,
      setData,
      post,
      processing: false,
      errors: {},
      reset,
      transform,
    }
  }

  return {
    ...actual,
    Head: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    useForm: useFormMock,
    router: {
      ...actual.router,
      post: postMock,
      delete: vi.fn(),
    },
  }
})

describe('OrganizationsAdmin page', () => {
  beforeEach(() => {
    postMock.mockClear()
  })

  test('renders organizations table for super admin', () => {
    const organizations = [
      {
        id: 1,
        name: 'Cabinet Alpha',
        slug: 'cabinet-alpha',
        ownerId: 7,
        usersCount: 3,
        employeesCount: 10,
        createdAt: '2025-01-01T00:00:00.000Z',
      },
    ]

    render(<OrganizationsAdmin organizations={organizations} {...PAGE} />)

    expect(screen.getByText(/Organisations clientes/i)).toBeInTheDocument()
    expect(screen.getByText('Cabinet Alpha')).toBeInTheDocument()
    expect(screen.getByText('cabinet-alpha')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
  })

  test('does not show create organization dialog until open button is clicked', () => {
    render(<OrganizationsAdmin organizations={[]} {...PAGE} />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Nouvelle organisation')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Créer une organisation/i }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Nouvelle organisation')).toBeInTheDocument()
  })

  // Ces endpoints attendent l'id d'un utilisateur : on vise le propriétaire (admin),
  // jamais l'id de l'organisation (régression : `/auth/impersonate/<org.id>`).
  const orgWithOwner = {
    id: 42,
    name: 'Cabinet Beta',
    slug: 'cabinet-beta',
    ownerId: 314,
    usersCount: 2,
    employeesCount: 5,
    createdAt: '2025-02-01T00:00:00.000Z',
  }

  test('posts impersonation for the organization owner user, not the organization id', () => {
    render(<OrganizationsAdmin organizations={[orgWithOwner]} {...PAGE} />)

    fireEvent.click(screen.getByRole('button', { name: /Impersonation/i }))

    expect(postMock).toHaveBeenCalledTimes(1)
    expect(postMock).toHaveBeenCalledWith(
      '/auth/impersonate/314',
      undefined,
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('posts a password reset link request for the organization owner user, not the organization id', () => {
    render(<OrganizationsAdmin organizations={[orgWithOwner]} {...PAGE} />)

    fireEvent.click(screen.getByRole('button', { name: /Envoyer un lien de réinitialisation/i }))

    expect(postMock).toHaveBeenCalledTimes(1)
    expect(postMock).toHaveBeenCalledWith(
      '/auth/reset-password/314',
      undefined,
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('sans administrateur actif : le dit, sans action de compte, avec un lien vers les comptes (#229)', () => {
    render(<OrganizationsAdmin organizations={[{ ...orgWithOwner, ownerId: null }]} {...PAGE} />)

    expect(screen.queryByRole('button', { name: /Impersonation/i })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /lien de réinitialisation/i })
    ).not.toBeInTheDocument()
    expect(screen.getByText('Aucun administrateur actif')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir les comptes de Cabinet Beta' })).toHaveAttribute(
      'href',
      '/dashboard/super-admin/organizations/42'
    )
  })

  test('submits create organization form with owner fields via modal', () => {
    render(<OrganizationsAdmin organizations={[]} {...PAGE} />)

    fireEvent.click(screen.getByRole('button', { name: /Créer une organisation/i }))

    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByPlaceholderText('Cabinet Dupont'), {
      target: { value: 'Cabinet Gamma' },
    })
    fireEvent.change(within(dialog).getByPlaceholderText('Jean Dupont'), {
      target: { value: 'Gamma Owner' },
    })
    fireEvent.change(within(dialog).getByPlaceholderText('jean.dupont@cabinet.fr'), {
      target: { value: 'owner@gamma.test' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Créer et inviter/i }))

    expect(postMock).toHaveBeenCalledWith(
      '/dashboard/super-admin/organizations',
      expect.objectContaining({
        name: 'Cabinet Gamma',
        ownerName: 'Gamma Owner',
        ownerEmail: 'owner@gamma.test',
      }),
      expect.any(Object)
    )
  })
})
