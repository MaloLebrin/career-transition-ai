import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { LatestPdfJob } from '#shared/types/pdf_export/latest_job'
import { useLivePdfExport } from '../../../inertia/hooks/use_live_pdf_export'

const mocks = vi.hoisted(() => ({
  reload: vi.fn(),
  handler: null as null | ((data: unknown) => void),
}))

vi.mock('@inertiajs/react', () => ({ router: { reload: mocks.reload } }))
vi.mock('../../../inertia/hooks/use_auth', () => ({ useAuth: () => ({ user: { id: 5 } }) }))
vi.mock('@adonisjs/transmit-client', () => ({
  Transmit: class {
    subscription() {
      return {
        create: () => Promise.resolve(),
        delete: () => Promise.resolve(),
        onMessage: (handler: (data: unknown) => void) => {
          mocks.handler = handler
          return () => {}
        },
      }
    }
  },
}))

const FILE = '/dashboard/pdf-exports/8/download'

async function setup(initial: LatestPdfJob | null) {
  const hook = renderHook(({ job }) => useLivePdfExport(1, job), { initialProps: { job: initial } })
  await act(async () => {})
  return {
    ...hook,
    emit: (status: string, employeeId = 1) =>
      act(() => mocks.handler?.({ id: 9, status, employeeId })),
  }
}

describe('useLivePdfExport (#222)', () => {
  beforeEach(() => {
    mocks.reload.mockClear()
    mocks.handler = null
  })

  test('garde l’ancien fichier pendant la génération, puis propose le nouveau', async () => {
    const { result, emit } = await setup({
      id: 8,
      status: 'completed',
      downloadUrl: FILE,
      outdated: true,
    })

    emit('processing')
    expect(result.current).toEqual({
      id: 9,
      status: 'processing',
      downloadUrl: FILE,
      outdated: true,
    })
    expect(mocks.reload).not.toHaveBeenCalled()

    emit('completed')
    expect(result.current).toEqual({
      id: 9,
      status: 'completed',
      downloadUrl: '/dashboard/pdf-exports/9/download',
      outdated: false,
    })
    // Un rechargement consommerait le message flash de l'action en cours.
    expect(mocks.reload).not.toHaveBeenCalled()
  })

  test('échec : ancien fichier conservé', async () => {
    const { result, emit } = await setup({
      id: 8,
      status: 'completed',
      downloadUrl: FILE,
      outdated: true,
    })

    emit('failed')

    expect(result.current).toMatchObject({ id: 9, status: 'failed', downloadUrl: FILE })
    expect(mocks.reload).not.toHaveBeenCalled()
  })

  test('ignore les exports d’un autre candidat et suit les props du serveur', async () => {
    const { result, emit, rerender } = await setup(null)

    emit('completed', 2)
    expect(result.current).toBeNull()
    expect(mocks.reload).not.toHaveBeenCalled()

    const fresh: LatestPdfJob = { id: 9, status: 'completed', downloadUrl: FILE, outdated: true }
    rerender({ job: fresh })
    expect(result.current).toEqual(fresh)
  })
})
