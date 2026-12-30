import { describe, test, expect, vi, beforeEach } from 'vitest'
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react'
import type { LatestPdfJob } from '#shared/types/pdf_export/latest_job'
import EmployeeSynthesisPage from '../../../../../../inertia/pages/dashboard/conseiller/employees/Synthesis'

// ─── mocks ────────────────────────────────────────────────────────────────────

vi.mock('@inertiajs/react', async (importOriginal) => {
  const actual = (await importOriginal()) as object
  return {
    ...actual,
    Head: () => null,
    router: { post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  }
})

vi.mock('../../../../../../inertia/hooks/use_auth', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Advisor', role: 'advisor' as const },
    logout: vi.fn(),
  }),
}))

vi.mock('../../../../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({
    children,
    selectedEmployeeId,
  }: {
    children: React.ReactNode
    selectedEmployeeId?: string
  }) => (
    <div data-testid="layout" data-selected-employee-id={selectedEmployeeId ?? ''}>
      {children}
    </div>
  ),
}))

vi.mock('../../../../../../inertia/components/ui/AppLink', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

// ─── fixture ──────────────────────────────────────────────────────────────────

const baseEmployee = {
  id: 10,
  organizationId: 1,
  name: 'Marie Martin',
  email: 'marie@example.com',
  currentRole: 'Ingénieure',
  skills: [],
  experiences: [],
  educations: [],
  status: 'active' as const,
  onboarded: true,
  exercises: [],
  plan: [],
}

function makeSynthesis(shareStatus: 'draft' | 'shared') {
  return {
    shareStatus,
    sharedAt: null,
    expertCommentsShared: 'Bons résultats.',
    expertNotesInternal: 'Notes internes.',
    executiveSummaryOverride: null,
  }
}

// ─── tests ────────────────────────────────────────────────────────────────────

describe('EmployeeSynthesisPage — bouton PDF quand latestPdfJob est null', () => {
  beforeEach(async () => {
    const { router } = await import('@inertiajs/react')
    vi.mocked(router.post).mockClear()
    vi.mocked(router.put).mockClear()
  })

  test('bouton "Générer PDF (async)" visible quand synthèse partagée', () => {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={null}
      />
    )

    const btn = screen.getByRole('button', { name: /Générer PDF \(async\)/i })
    expect(btn).toBeInTheDocument()
    expect(btn).not.toBeDisabled()
  })

  test('bouton "Générer PDF (async)" disabled quand synthèse en draft', () => {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('draft')}
        latestCompletedByType={{}}
        latestPdfJob={null}
      />
    )

    const btn = screen.getByRole('button', { name: /Générer PDF \(async\)/i })
    expect(btn).toBeInTheDocument()
    // disabled car !isShared
    expect(btn).toBeDisabled()
  })

  test('clic sur "Générer" appelle router.post avec la bonne URL', async () => {
    const { router } = await import('@inertiajs/react')
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={null}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Générer PDF \(async\)/i }))

    expect(router.post).toHaveBeenCalledOnce()
    expect(router.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/10/synthesis/pdf',
      {},
      expect.objectContaining({ preserveScroll: true })
    )
  })
})

describe('EmployeeSynthesisPage — bouton PDF quand downloadUrl disponible', () => {
  beforeEach(async () => {
    const { router } = await import('@inertiajs/react')
    vi.mocked(router.post).mockClear()
  })

  test('affiche le lien "Télécharger PDF" quand downloadUrl est défini', () => {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={{
          id: 99,
          status: 'completed',
          downloadUrl: '/dashboard/pdf-exports/99/download',
          outdated: false,
        }}
      />
    )

    const link = screen.getByRole('link', { name: /Télécharger PDF/i })
    expect(link).toBeInTheDocument()
    expect(link).toHaveAttribute('href', '/dashboard/pdf-exports/99/download')

    // Le bouton "Générer" ne doit pas être affiché
    expect(screen.queryByRole('button', { name: /Générer PDF/i })).not.toBeInTheDocument()
  })

  function renderJob(latestPdfJob: LatestPdfJob, shareStatus: 'draft' | 'shared' = 'shared') {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis(shareStatus)}
        latestCompletedByType={{}}
        latestPdfJob={latestPdfJob}
      />
    )
  }

  const file = '/dashboard/pdf-exports/99/download'

  test('génération en cours : message, aucun second export possible (#222)', () => {
    renderJob({ id: 88, status: 'processing', downloadUrl: null, outdated: false })

    expect(screen.getByRole('status')).toHaveTextContent('Génération du PDF en cours…')
    expect(screen.queryByRole('button', { name: /générer PDF/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Télécharger PDF/i })).not.toBeInTheDocument()
  })

  test('PDF périmé : « Régénérer PDF » à côté de l’ancien fichier (#222)', async () => {
    const { router } = await import('@inertiajs/react')
    renderJob({ id: 99, status: 'completed', downloadUrl: file, outdated: true })

    expect(screen.getByRole('link', { name: 'Télécharger PDF' })).toHaveAttribute('href', file)
    fireEvent.click(screen.getByRole('button', { name: 'Régénérer PDF' }))
    expect(router.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/10/synthesis/pdf',
      {},
      expect.objectContaining({ preserveScroll: true })
    )
  })

  test('PDF périmé, synthèse non partagée : régénération désactivée, fichier lisible (#222)', () => {
    renderJob({ id: 99, status: 'completed', downloadUrl: file, outdated: true }, 'draft')

    expect(screen.getByRole('button', { name: 'Régénérer PDF' })).toBeDisabled()
    expect(screen.getByRole('link', { name: 'Télécharger PDF' })).toBeInTheDocument()
  })

  test('régénération en cours ou en échec : l’ancien fichier reste proposé (#222)', () => {
    renderJob({ id: 100, status: 'pending', downloadUrl: file, outdated: true })
    expect(screen.getByRole('link', { name: 'Télécharger PDF' })).toHaveAttribute('href', file)
    expect(screen.queryByRole('button', { name: 'Régénérer PDF' })).not.toBeInTheDocument()
    cleanup()

    renderJob({ id: 100, status: 'failed', downloadUrl: file, outdated: true })
    expect(screen.getByRole('link', { name: 'Télécharger PDF' })).toHaveAttribute('href', file)
    expect(screen.getByRole('button', { name: 'Relancer le PDF' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Régénérer PDF' })).not.toBeInTheDocument()
  })
})

describe('EmployeeSynthesisPage — informations de base', () => {
  test("affiche le nom de l'employé", () => {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={null}
      />
    )

    expect(screen.getByText('Marie Martin')).toBeInTheDocument()
  })

  test('passe selectedEmployeeId au DashboardLayout', () => {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={null}
      />
    )

    expect(screen.getByTestId('layout')).toHaveAttribute('data-selected-employee-id', '10')
  })
})

describe('EmployeeSynthesisPage — export PDF en échec (#72)', () => {
  const failedJob = { id: 77, status: 'failed' as const, downloadUrl: null, outdated: false }

  function renderFailed() {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={failedJob}
      />
    )
  }

  test('propose de relancer ou supprimer l’export en échec', async () => {
    const { router } = await import('@inertiajs/react')
    renderFailed()

    fireEvent.click(screen.getByRole('button', { name: 'Relancer le PDF' }))
    expect(router.post).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/10/synthesis/pdf/77/retry',
      {},
      { preserveScroll: true }
    )

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer l’export en échec' }))
    expect(router.delete).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/10/synthesis/pdf/77',
      { preserveScroll: true }
    )
  })

  test('aucune action d’échec quand le dernier export est terminé ou absent', () => {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee}
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={{ id: 5, status: 'completed', downloadUrl: '/x', outdated: false }}
      />
    )

    expect(screen.queryByRole('button', { name: 'Relancer le PDF' })).not.toBeInTheDocument()
  })
})

describe('EmployeeSynthesisPage — score des résultats (#168)', () => {
  test('n’affiche aucun score, même historique (constante du front)', () => {
    render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={
          {
            ...baseEmployee,
            exercises: [
              {
                id: 1,
                type: 'MOTIVATION',
                status: 'completed',
                date: '2026-01-15',
                quantitativeScore: 10,
              },
              {
                id: 2,
                type: 'VALUES',
                status: 'completed',
                date: '2026-01-15',
                quantitativeScore: 0,
              },
            ],
          } as never
        }
        synthesis={makeSynthesis('shared')}
        latestCompletedByType={{}}
        latestPdfJob={null}
      />
    )

    expect(screen.getByText('Analyse Motivations')).toBeInTheDocument()
    expect(screen.queryByText(/Score/)).not.toBeInTheDocument()
  })
})

describe('EmployeeSynthesisPage — enregistrement refusé (#181)', () => {
  beforeEach(async () => {
    const { router } = await import('@inertiajs/react')
    vi.mocked(router.put).mockClear()
  })

  function renderPage() {
    return render(
      <EmployeeSynthesisPage
        employeeId="10"
        employee={baseEmployee as never}
        synthesis={makeSynthesis('draft')}
        latestCompletedByType={{}}
        latestPdfJob={null}
      />
    )
  }

  test('les trois textes sont bornés à la longueur acceptée par le serveur', () => {
    renderPage()

    for (const name of ['Commentaires partageables', 'Résumé exécutif', 'Notes internes']) {
      expect(screen.getByRole('textbox', { name })).toHaveAttribute('maxLength', '20000')
    }
  })

  test('affiche l’erreur de validation sous le champ refusé, puis l’efface au succès', async () => {
    const { router } = await import('@inertiajs/react')
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    const options = vi.mocked(router.put).mock.calls[0][2] as {
      onError: (errors: Record<string, string>) => void
      onSuccess: () => void
    }
    act(() => options.onError({ expertNotesInternal: 'Le texte est trop long.' }))

    const field = screen.getByRole('textbox', { name: 'Notes internes' })
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Le texte est trop long.')

    act(() => options.onSuccess())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'false')
  })

  test('envoie le texte saisi au serveur', async () => {
    const { router } = await import('@inertiajs/react')
    renderPage()

    fireEvent.change(screen.getByRole('textbox', { name: 'Résumé exécutif' }), {
      target: { value: 'Synthèse courte' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(vi.mocked(router.put).mock.calls[0][1]).toMatchObject({
      executiveSummaryOverride: 'Synthèse courte',
    })
  })
})
