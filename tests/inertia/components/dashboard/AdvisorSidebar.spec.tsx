import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { AdvisorSidebar } from '../../../../inertia/components/dashboard/AdvisorSidebar'

const pageProps = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))

vi.mock('@inertiajs/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@inertiajs/react')>()
  return {
    ...actual,
    usePage: () => ({
      url: '/dashboard/conseiller/employees',
      props: pageProps.value,
    }),
  }
})

describe('AdvisorSidebar', () => {
  test('super admin sees Supervision section with platform links and Design, not conseiller nav or candidate list', () => {
    render(<AdvisorSidebar showSuperAdminLinks />)

    expect(screen.getByText('Supervision')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Supervision Plateforme/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Organisations$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Design$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Exports PDF$/ })).toHaveAttribute(
      'href',
      '/dashboard/super-admin/pdf-exports'
    )

    expect(screen.queryByText('Navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Bureau$/ })).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Filtrer par nom...')).not.toBeInTheDocument()
  })

  test('advisor sees Navigation and candidate list, not super-admin-only links', () => {
    render(<AdvisorSidebar showSuperAdminLinks={false} />)

    expect(screen.getByText('Navigation')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Bureau$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^PDF générés/ })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/pdf-exports'
    )
    expect(screen.getByPlaceholderText('Filtrer par nom...')).toBeInTheDocument()

    expect(screen.queryByRole('link', { name: /^Organisations$/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Supervision')).not.toBeInTheDocument()
  })

  test('« Messages » n’apparaît que pour l’équipe plateforme', () => {
    pageProps.value = { user: { id: 1, role: 'advisor', isPlatformTeam: true } }
    const { unmount } = render(<AdvisorSidebar />)
    expect(screen.getByRole('link', { name: /^Messages$/ })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/chat'
    )
    unmount()

    pageProps.value = { user: { id: 2, role: 'advisor', isPlatformTeam: false } }
    render(<AdvisorSidebar />)
    expect(screen.queryByRole('link', { name: /^Messages$/ })).not.toBeInTheDocument()
    pageProps.value = {}
  })

  test('liste bornée (#176) : candidats de la prop sidebarEmployees, lien vers la liste paginée', () => {
    pageProps.value = {
      sidebarEmployees: {
        items: [
          { id: 1, name: 'Alice Martin', onboarded: true },
          { id: 2, name: 'Bruno Petit', onboarded: false },
        ],
        total: 80,
      },
    }
    render(<AdvisorSidebar />)

    expect(screen.getByRole('link', { name: 'Alice Martin' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees/1'
    )
    // Même périmètre que le total affiché : sans les fiches archivées (#213).
    expect(screen.getByRole('link', { name: 'Voir les 80 candidats' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees?status=unarchived'
    )

    fireEvent.change(screen.getByPlaceholderText('Filtrer par nom...'), {
      target: { value: 'bru' },
    })
    expect(screen.queryByRole('link', { name: 'Alice Martin' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bruno Petit' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Chercher dans tous les candidats' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees?search=bru'
    )
    pageProps.value = {}
  })

  test('liste complète : pas de lien « Voir les N candidats »', () => {
    pageProps.value = {
      sidebarEmployees: { items: [{ id: 1, name: 'Alice Martin', onboarded: true }], total: 1 },
    }
    const { container } = render(<AdvisorSidebar />)

    expect(within(container).getByRole('link', { name: 'Alice Martin' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Voir les/ })).not.toBeInTheDocument()
    pageProps.value = {}
  })

  test('filtre sans correspondance, liste tronquée : pas de faux « Aucun résultat »', () => {
    pageProps.value = {
      sidebarEmployees: {
        items: [
          { id: 1, name: 'Alice Martin', onboarded: true },
          { id: 2, name: 'Bruno Petit', onboarded: false },
        ],
        total: 80,
      },
    }
    render(<AdvisorSidebar />)

    fireEvent.change(screen.getByPlaceholderText('Filtrer par nom...'), {
      target: { value: 'Zoé' },
    })
    expect(screen.queryByText('Aucun résultat')).not.toBeInTheDocument()
    expect(screen.getByText('Pas parmi les 2 premiers noms')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Chercher dans tous les candidats' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees?search=Zo%C3%A9'
    )
    pageProps.value = {}
  })

  test('liste complète : un terme (ex. un e-mail) renvoie vers la recherche serveur', () => {
    pageProps.value = {
      sidebarEmployees: { items: [{ id: 1, name: 'Alice Martin', onboarded: true }], total: 1 },
    }
    render(<AdvisorSidebar />)

    fireEvent.change(screen.getByPlaceholderText('Filtrer par nom...'), {
      target: { value: 'alice@acme.fr' },
    })
    expect(screen.getByText('Aucun résultat')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Chercher dans tous les candidats' })).toHaveAttribute(
      'href',
      '/dashboard/conseiller/employees?search=alice%40acme.fr'
    )
    pageProps.value = {}
  })
})
