import { act, renderHook } from '@testing-library/react'
import type React from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { extractCVData } from '../../../inertia/helpers/ai'
import { useCvExtraction } from '../../../inertia/hooks/use_cv_extraction'

vi.mock('../../../inertia/helpers/ai', () => ({ extractCVData: vi.fn() }))

const changeEvent = (files: File[]) =>
  ({ target: { files } }) as unknown as React.ChangeEvent<HTMLInputElement>

describe('useCvExtraction', () => {
  beforeEach(() => vi.mocked(extractCVData).mockReset())

  test('extrait le CV choisi et passe le résultat', async () => {
    let resolve!: (value: { name: string }) => void
    vi.mocked(extractCVData).mockReturnValue(new Promise((r) => (resolve = r)) as never)
    const onExtracted = vi.fn()
    const { result } = renderHook(() => useCvExtraction(onExtracted))
    const file = new File(['cv'], 'cv.pdf')

    let pending!: Promise<void>
    act(() => {
      pending = result.current.handleFileChange(changeEvent([file]))
    })
    expect(result.current.isExtracting).toBe(true)

    await act(async () => {
      resolve({ name: 'Zoé' })
      await pending
    })
    expect(extractCVData).toHaveBeenCalledWith(file)
    expect(onExtracted).toHaveBeenCalledWith({ name: 'Zoé' })
    expect(result.current.isExtracting).toBe(false)
  })

  test('extraction vide : rien n’est appliqué', async () => {
    vi.mocked(extractCVData).mockResolvedValue(null)
    const onExtracted = vi.fn()
    const { result } = renderHook(() => useCvExtraction(onExtracted))

    await act(() => result.current.handleFileChange(changeEvent([new File(['cv'], 'cv.pdf')])))
    expect(onExtracted).not.toHaveBeenCalled()
    expect(result.current.isExtracting).toBe(false)
  })

  test('aucun fichier : pas d’appel à l’IA', async () => {
    const { result } = renderHook(() => useCvExtraction(vi.fn()))
    await act(() => result.current.handleFileChange(changeEvent([])))
    expect(extractCVData).not.toHaveBeenCalled()
  })
})
