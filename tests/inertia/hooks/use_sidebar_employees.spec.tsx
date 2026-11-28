import { renderHook } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { useSidebarEmployees } from '../../../inertia/hooks/use_sidebar_employees'

const pageProps = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))

vi.mock('@inertiajs/react', () => ({
  usePage: () => ({ props: pageProps.value }),
}))

const items = [
  { id: 1, name: 'Alice Martin', onboarded: true },
  { id: 2, name: 'Bruno Petit', onboarded: false },
]

describe('useSidebarEmployees (#176)', () => {
  test('prop absente : liste vide, rien de tronqué', () => {
    pageProps.value = {}
    const { result } = renderHook(() => useSidebarEmployees())
    expect(result.current).toEqual({
      employees: [],
      filteredEmployees: [],
      total: 0,
      truncated: false,
    })
  })

  test('filtre par nom, sans tenir compte de la casse', () => {
    pageProps.value = { sidebarEmployees: { items, total: 2 } }
    const { result } = renderHook(() => useSidebarEmployees('  bRu '))
    expect(result.current.filteredEmployees.map((e) => e.id)).toEqual([2])
    expect(result.current.truncated).toBe(false)
  })

  test('truncated quand le serveur a borné la liste', () => {
    pageProps.value = { sidebarEmployees: { items, total: 80 } }
    const { result } = renderHook(() => useSidebarEmployees())
    expect(result.current.employees).toHaveLength(2)
    expect(result.current.total).toBe(80)
    expect(result.current.truncated).toBe(true)
  })
})
