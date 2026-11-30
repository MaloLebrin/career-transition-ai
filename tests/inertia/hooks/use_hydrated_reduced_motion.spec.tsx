import { renderHook } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

let prefersReduced: boolean | null = true
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>()
  return { ...actual, useReducedMotion: () => prefersReduced }
})

const { useHydratedReducedMotion } = await import('~/hooks/use_hydrated_reduced_motion')

describe('useHydratedReducedMotion', () => {
  test('suit la préférence une fois monté', () => {
    prefersReduced = true
    expect(renderHook(() => useHydratedReducedMotion()).result.current).toBe(true)
  })

  test('sans préférence (ou inconnue) : animations conservées', () => {
    prefersReduced = false
    expect(renderHook(() => useHydratedReducedMotion()).result.current).toBe(false)
    prefersReduced = null
    expect(renderHook(() => useHydratedReducedMotion()).result.current).toBe(false)
  })
})
