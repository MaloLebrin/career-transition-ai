import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { ErrorFallbackCard } from '../../../../inertia/components/errors/ErrorFallbackCard'

describe('ErrorFallbackCard (#178)', () => {
  afterEach(() => vi.restoreAllMocks())

  test('annonce l’erreur sans détail technique et propose de réessayer', () => {
    const onRetry = vi.fn()
    render(<ErrorFallbackCard onRetry={onRetry} />)

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Cette page n’a pas pu s’afficher' })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  test('« Recharger la page » recharge', () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    render(<ErrorFallbackCard onRetry={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Recharger la page' }))
    expect(reload).toHaveBeenCalledOnce()
  })
})
