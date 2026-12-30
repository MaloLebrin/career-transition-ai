import type { ExerciseAnalysisView } from '#shared/types/exercise/analysis'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import { QualitativeAnalysisStatusNotice } from '~/components/dashboard/exercises/QualitativeAnalysisStatusNotice'
import { resetInertiaMock, routerSpies } from '../../../support/inertia_mock'
import { renderWithUser } from '../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

const RETRY_URL = '/dashboard/conseiller/employees/5/exercises/results/values/analysis/retry'

function notice(analysis: ExerciseAnalysisView | null | undefined, exhaustedHint?: string) {
  return (
    <QualitativeAnalysisStatusNotice
      analysis={analysis}
      retryUrl={RETRY_URL}
      only={['result']}
      exhaustedHint={exhaustedHint}
    />
  )
}

describe('QualitativeAnalysisStatusNotice (#171, #225)', () => {
  beforeEach(() => resetInertiaMock())

  test('échec définitif : message sans détail technique et relance par router.post', async () => {
    const { user } = renderWithUser(notice({ status: 'failed', canLaunch: true }))

    expect(screen.getByRole('alert')).toHaveTextContent(/n’a pas pu être générée/)
    expect(screen.getByRole('alert')).not.toHaveTextContent(/fournisseur/i)
    await user.click(screen.getByRole('button', { name: 'Relancer l’analyse' }))

    expect(routerSpies.post).toHaveBeenCalledWith(
      RETRY_URL,
      {},
      expect.objectContaining({ preserveScroll: true, only: ['result'] })
    )
  })

  test('échec non relançable : conseil sans bouton', () => {
    render(notice({ status: 'failed', canLaunch: false }, 'Terminez de nouveau l’exercice.'))

    expect(screen.getByRole('alert')).toHaveTextContent(/Terminez de nouveau l’exercice\./)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test('analyse en cours : indication sans bouton', () => {
    render(notice({ status: 'pending', canLaunch: false }))

    expect(screen.getByRole('status')).toHaveTextContent(/en cours de génération/)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test('aucun fournisseur IA : analyse indisponible, sans bouton ni attente', () => {
    render(notice({ status: 'unavailable', canLaunch: false }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'L’analyse IA n’est pas disponible pour le moment.'
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test('fournisseur configuré depuis : l’analyse peut être lancée', async () => {
    const { user } = renderWithUser(notice({ status: 'unavailable', canLaunch: true }))

    await user.click(screen.getByRole('button', { name: 'Lancer l’analyse' }))

    expect(routerSpies.post).toHaveBeenCalledTimes(1)
  })

  test.each([{ status: 'done', canLaunch: false } as const, null, undefined])(
    'rien n’est affiché : %o',
    (analysis) => {
      const { container } = render(notice(analysis))
      expect(container).toBeEmptyDOMElement()
    }
  )
})
