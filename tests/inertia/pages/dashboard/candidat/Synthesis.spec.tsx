import { describe, test, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'
import type { CandidateSynthesisEmployee } from '#shared/types/employee_synthesis/candidate_view'
import Synthesis from '../../../../../inertia/pages/dashboard/candidat/Synthesis'

const transmitMock = vi.hoisted(() => ({
  channels: [] as string[],
  handler: null as null | ((data: unknown) => void),
}))

// ─── mocks ────────────────────────────────────────────────────────────────────

vi.mock('@inertiajs/react', async (importOriginal) => {
  const actual = (await importOriginal()) as object
  return {
    ...actual,
    Head: () => null,
    router: { post: vi.fn() },
  }
})

const { authState } = vi.hoisted(() => ({
  authState: {
    user: { id: 5, role: 'employee', name: 'Jean Dupont', accountType: 'b2b' } as Record<
      string,
      unknown
    >,
  },
}))

vi.mock('../../../../../inertia/hooks/use_auth', () => ({
  useAuth: () => ({ user: authState.user }),
}))

vi.mock('../../../../../inertia/hooks/use_billing', () => ({
  useBilling: () => ({ paymentsEnabled: false, resultsPriceCents: 4900, currency: 'eur' }),
}))

vi.mock('@adonisjs/transmit-client', () => ({
  Transmit: vi.fn().mockImplementation(() => ({
    subscription: (channel: string) => {
      transmitMock.channels.push(channel)
      return {
        create: () => Promise.resolve(),
        delete: () => Promise.resolve(),
        onMessage: (handler: (data: unknown) => void) => {
          transmitMock.handler = handler
          return () => {}
        },
      }
    },
  })),
}))

vi.mock('../../../../../inertia/components/dashboard/DashboardLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}))

// ─── fixture ──────────────────────────────────────────────────────────────────

const sharedEmployee: CandidateSynthesisEmployee = {
  name: 'Jean Dupont',
  email: 'jean.dupont@example.com',
  roleText: 'Chef de projet › Formateur',
  summary: null,
  experiences: [],
  educations: [],
  skills: [],
  results: [],
}

const sharedSynthesis = {
  shareStatus: 'shared' as const,
  sharedAt: null,
  expertCommentsShared: 'Vous faites du bon travail.',
  executiveSummaryOverride: null,
}

// ─── tests ────────────────────────────────────────────────────────────────────

describe('CandidateSynthesisPage — bouton PDF', () => {
  beforeEach(() => {
    transmitMock.channels = []
    transmitMock.handler = null
  })

  test('affiche "Générer le PDF" quand latestPdfJob est null', () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={null}
      />
    )

    expect(screen.getByRole('button', { name: /Générer le PDF/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Télécharger le PDF/i })).not.toBeInTheDocument()
  })

  test('affiche la génération en cours quand le dernier export est en attente', () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={{ id: 7, status: 'pending', downloadUrl: null, outdated: false }}
      />
    )

    expect(screen.getByRole('status')).toHaveTextContent(/Génération du PDF en cours/i)
    expect(screen.queryByRole('button', { name: /générer/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Télécharger le PDF/i })).not.toBeInTheDocument()
  })

  test('propose de réessayer quand la génération a échoué', () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={{ id: 7, status: 'failed', downloadUrl: null, outdated: false }}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/a échoué/i)
    expect(screen.getByRole('button', { name: /Générer le PDF/i })).toBeInTheDocument()
  })

  test('affiche le lien dès que Transmit annonce le PDF prêt (#70)', async () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={{ id: 9, status: 'processing', downloadUrl: null, outdated: false }}
      />
    )
    await act(async () => {})
    expect(transmitMock.channels).toEqual(['users/5/pdf-exports'])

    // Export d'un autre candidat : ignoré.
    act(() => transmitMock.handler?.({ id: 10, status: 'completed', employeeId: 2 }))
    expect(screen.queryByRole('link', { name: /Télécharger le PDF/i })).not.toBeInTheDocument()

    act(() => transmitMock.handler?.({ id: 9, status: 'completed', employeeId: 1 }))
    expect(screen.getByRole('link', { name: /Télécharger le PDF/i })).toHaveAttribute(
      'href',
      '/dashboard/pdf-exports/9/download'
    )
  })

  test('affiche le lien de téléchargement quand downloadUrl est défini', () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={{
          id: 42,
          status: 'completed',
          downloadUrl: '/dashboard/pdf-exports/42/download',
          outdated: false,
        }}
      />
    )

    const link = screen.getByRole('link', { name: /Télécharger le PDF/i })
    expect(link).toBeInTheDocument()
    expect(link).toHaveAttribute('href', '/dashboard/pdf-exports/42/download')
    expect(screen.queryByRole('button', { name: /générer/i })).not.toBeInTheDocument()
  })

  const file = '/dashboard/pdf-exports/42/download'

  test('PDF périmé : l’ancien reste téléchargeable et « Régénérer » lance un nouvel export (#222)', async () => {
    const { router } = await import('@inertiajs/react')
    vi.mocked(router.post).mockClear()
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={{ id: 42, status: 'completed', downloadUrl: file, outdated: true }}
      />
    )

    expect(screen.getByRole('link', { name: 'Télécharger le PDF' })).toHaveAttribute('href', file)
    expect(screen.getByText(/a pu changer depuis ce PDF/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Régénérer le PDF' }))
    expect(router.post).toHaveBeenCalledWith(
      '/dashboard/candidat/synthesis/pdf',
      {},
      { preserveScroll: true }
    )
  })

  test('régénération en cours : ancien PDF conservé, pas de second export possible (#222)', () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={{ id: 43, status: 'processing', downloadUrl: file, outdated: true }}
      />
    )

    expect(screen.getByRole('link', { name: 'Télécharger le PDF' })).toHaveAttribute('href', file)
    expect(screen.getByRole('status')).toHaveTextContent(/le PDF précédent reste disponible/)
    expect(screen.queryByRole('button', { name: /générer/i })).not.toBeInTheDocument()
  })

  test('régénération en échec : message, ancien PDF et nouvel essai (#222)', () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={{ id: 43, status: 'failed', downloadUrl: file, outdated: true }}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/a échoué/)
    expect(screen.getByRole('link', { name: 'Télécharger le PDF' })).toHaveAttribute('href', file)
    expect(screen.getByRole('button', { name: 'Régénérer le PDF' })).toBeInTheDocument()
  })

  test('clic sur "Générer" appelle router.post avec la bonne URL', async () => {
    const { router } = await import('@inertiajs/react')
    vi.mocked(router.post).mockClear()

    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={null}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Générer le PDF/i }))
    expect(router.post).toHaveBeenCalledOnce()
    expect(router.post).toHaveBeenCalledWith(
      '/dashboard/candidat/synthesis/pdf',
      {},
      { preserveScroll: true }
    )
  })
})

describe('CandidateSynthesisPage — synthèse non partagée', () => {
  test('affiche le message "pas encore partagée" sans bouton PDF', () => {
    render(
      <Synthesis
        shared={false}
        employeeId="1"
        employee={null}
        synthesis={null}
        latestPdfJob={null}
      />
    )

    expect(screen.getByText(/pas encore partagée/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /générer/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Télécharger/i })).not.toBeInTheDocument()
  })
})

describe('CandidateSynthesisPage — verrouillage forfait (#101)', () => {
  test('B2C non payé : carte « réservé au forfait », rien de la synthèse', () => {
    render(
      <Synthesis
        shared={false}
        lockedReason="payment"
        employeeId="1"
        employee={null}
        synthesis={null}
        latestPdfJob={null}
      />
    )

    expect(
      screen.getByRole('region', { name: 'Votre synthèse est réservée au forfait' })
    ).toBeInTheDocument()
    expect(screen.getByText('Paiement bientôt disponible')).toBeInTheDocument()
    expect(screen.queryByText(/pas encore partagée/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Générer le PDF/i })).not.toBeInTheDocument()
  })

  test('B2B non partagée : message d’attente inchangé', () => {
    render(
      <Synthesis
        shared={false}
        lockedReason={null}
        employeeId="1"
        employee={null}
        synthesis={null}
        latestPdfJob={null}
      />
    )

    expect(screen.getByText(/pas encore partagée par votre expert/)).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  test('B2C payé sans partage : la synthèse s’affiche sous « Votre synthèse »', () => {
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={{
          ...sharedSynthesis,
          shareStatus: 'draft' as const,
          expertCommentsShared: null,
        }}
        latestPdfJob={null}
      />
    )

    expect(screen.getByText('Votre synthèse')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Générer le PDF/i })).toBeInTheDocument()
    expect(screen.getByText('Aucun commentaire partagé pour le moment.')).toBeInTheDocument()
    expect(screen.queryByText('Résumé')).not.toBeInTheDocument()
  })
})

describe('CandidateSynthesisPage — commentaires de l’expert', () => {
  test('sans commentaire partagé, le compagnon au repos accompagne le message', () => {
    const { unmount } = render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={{ ...sharedSynthesis, expertCommentsShared: null }}
        latestPdfJob={null}
      />
    )
    expect(screen.getByText('Aucun commentaire partagé pour le moment.')).toBeInTheDocument()
    expect(document.querySelector('svg[data-pose="rest"]')).not.toBeNull()
    unmount()

    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={null}
      />
    )
    expect(screen.getByText('Vous faites du bon travail.')).toBeInTheDocument()
    expect(document.querySelector('svg[data-pose]')).toBeNull()
  })
})

describe('CandidateSynthesisPage — accompagnement par un expert (#103)', () => {
  test('un particulier voit le lien vers la demande d’accompagnement, pas un candidat B2B', () => {
    authState.user = { id: 5, role: 'employee', name: 'Jean Dupont', accountType: 'b2c' }
    const { unmount } = render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={null}
      />
    )
    expect(screen.getByRole('link', { name: 'Être accompagné par un expert' })).toHaveAttribute(
      'href',
      '/dashboard/candidat/accompagnement'
    )
    unmount()

    authState.user = { id: 5, role: 'employee', name: 'Jean Dupont', accountType: 'b2b' }
    render(
      <Synthesis
        shared={true}
        employeeId="1"
        employee={sharedEmployee}
        synthesis={sharedSynthesis}
        latestPdfJob={null}
      />
    )
    expect(
      screen.queryByRole('link', { name: 'Être accompagné par un expert' })
    ).not.toBeInTheDocument()
  })
})

describe('CandidateSynthesisPage — contenu du PDF à l’écran (#236)', () => {
  const page = (employee: Partial<CandidateSynthesisEmployee>) => (
    <Synthesis
      shared={true}
      employeeId="1"
      employee={{ ...sharedEmployee, ...employee }}
      synthesis={sharedSynthesis}
      latestPdfJob={null}
    />
  )

  test('profil, parcours, compétences et résultats s’affichent', () => {
    render(
      page({
        summary: 'Dix ans de gestion.',
        experiences: [
          {
            id: 1,
            title: 'Cheffe de projet',
            company: 'Atelier Nord',
            type: 'CDI',
            startDate: '2020-01-15',
            endDate: null,
            isCurrent: true,
            description: 'Pilotage.',
          },
        ],
        educations: [
          {
            id: 2,
            degree: 'Master gestion',
            school: 'IAE',
            startDate: '2014-09-15',
            endDate: '2016-06-15',
            isCurrent: false,
            description: null,
          },
        ],
        skills: [{ name: 'Excel', level: 4 }],
        results: [
          {
            id: 3,
            type: 'motivation',
            date: '2026-05-04T10:00:00.000Z',
            duration: 90,
            data: { top: [{ rank: 1, label: 'Autonomie' }], bottom: [] },
            qualitativeAnalysis: 'Vous cherchez de l’autonomie.',
          },
          {
            id: 4,
            type: 'targeting',
            date: '2026-05-03T10:00:00.000Z',
            duration: 0,
            data: {
              targets: [
                {
                  name: 'AFPA',
                  type: 'Entreprise',
                  actions: [{ id: 'a', label: 'Appeler', dueDate: '2026-06-01', done: true }],
                },
              ],
            },
            qualitativeAnalysis: null,
          },
        ],
      })
    )

    expect(screen.getByText('Chef de projet › Formateur')).toBeInTheDocument()
    expect(screen.getByText('Dix ans de gestion.')).toBeInTheDocument()
    expect(screen.getByText(/Atelier Nord · CDI · .* – à ce jour/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Master gestion' })).toBeInTheDocument()
    expect(screen.getByText('4/5')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Résultats des exercices' })).toBeInTheDocument()
    expect(screen.getByText('4 mai 2026 · 1 min 30 s')).toBeInTheDocument()
    expect(screen.getByText('Autonomie')).toBeInTheDocument()
    expect(screen.getByText('Vous cherchez de l’autonomie.')).toBeInTheDocument()
    expect(screen.getByText('Appeler', { exact: false })).toHaveTextContent('Fait : Appeler')
    // Lecture seule : le plan d'action se modifie sur la page de résultat.
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  test('rubriques vides : pas de titre orphelin', () => {
    render(page({}))
    expect(screen.queryByText('Expériences professionnelles')).not.toBeInTheDocument()
    expect(screen.queryByText('Formations')).not.toBeInTheDocument()
    expect(screen.queryByText('Compétences')).not.toBeInTheDocument()
    expect(screen.queryByText('Résultats des exercices')).not.toBeInTheDocument()
  })
})
