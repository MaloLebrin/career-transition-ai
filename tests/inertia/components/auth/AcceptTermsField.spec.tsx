import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { AcceptTermsField } from '~/components/auth/AcceptTermsField'

describe('AcceptTermsField', () => {
  test('case décochée par défaut, transmet l’état coché', () => {
    const onChange = vi.fn()
    render(<AcceptTermsField checked={false} onChange={onChange} />)

    const checkbox = screen.getByRole('checkbox')
    expect(checkbox).not.toBeChecked()
    fireEvent.click(checkbox)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  test('l’erreur est reliée à la case', () => {
    render(<AcceptTermsField checked={false} onChange={vi.fn()} error="Acceptez les conditions." />)

    const checkbox = screen.getByRole('checkbox')
    expect(checkbox).toHaveAttribute('aria-invalid', 'true')
    expect(checkbox).toHaveAccessibleDescription('Acceptez les conditions.')
  })
})
