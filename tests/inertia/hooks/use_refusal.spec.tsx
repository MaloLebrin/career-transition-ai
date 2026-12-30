import { act, renderHook } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { useRefusal } from '~/hooks/use_refusal'

const refusedPage = { props: { flash: { error: 'Limite atteinte.' } } } as never
const acceptedPage = { props: { flash: { success: 'Enregistré.' } } } as never

describe('useRefusal', () => {
  test('redirection acceptée : la suite est exécutée', () => {
    const accepted = vi.fn()
    const { result } = renderHook(() => useRefusal())

    act(() => result.current.whenAccepted(accepted).onSuccess(acceptedPage))

    expect(accepted).toHaveBeenCalledExactlyOnceWith(acceptedPage)
    expect(result.current.refusal).toBeNull()
  })

  test('refus en flash : la suite est ignorée, le message gardé jusqu’au prochain envoi', () => {
    const accepted = vi.fn()
    const { result } = renderHook(() => useRefusal())

    act(() => result.current.whenAccepted(accepted).onSuccess(refusedPage))
    expect(accepted).not.toHaveBeenCalled()
    expect(result.current.refusal).toBe('Limite atteinte.')

    act(() => result.current.whenAccepted(accepted).onStart())
    expect(result.current.refusal).toBeNull()
  })
})
