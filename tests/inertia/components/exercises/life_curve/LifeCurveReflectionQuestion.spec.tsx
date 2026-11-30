import { describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { LifeCurveReflectionQuestion } from '~/components/exercises/life_curve/LifeCurveReflectionQuestion'

describe('LifeCurveReflectionQuestion', () => {
  test('affiche la question et la réponse, puis remonte la saisie', () => {
    const onChange = vi.fn()
    render(
      <LifeCurveReflectionQuestion label="Quelle forme ?" value="En vagues" onChange={onChange} />
    )
    expect(screen.getByText('Quelle forme ?')).toBeInTheDocument()
    const textarea = screen.getByRole('textbox')
    expect(textarea).toHaveValue('En vagues')

    fireEvent.change(textarea, { target: { value: 'Montante' } })
    expect(onChange).toHaveBeenCalledWith('Montante')
  })
})
