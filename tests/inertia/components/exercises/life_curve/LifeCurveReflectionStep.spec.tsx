import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import type { LifeCurveReflection } from '#shared/types/exercise/tool'
import { LifeCurveReflectionStep } from '~/components/exercises/life_curve/LifeCurveReflectionStep'
import { renderWithUser } from '../../../support/render'

const REFLECTION: LifeCurveReflection = {
  form: 'En vagues',
  mostlySatisfied: '',
  amplitude: '',
  explanation: '',
  surprise: '',
  coherence: '',
}

function renderStep() {
  const props = { onChange: vi.fn(), onBack: vi.fn(), onSubmit: vi.fn() }
  const utils = renderWithUser(<LifeCurveReflectionStep reflection={REFLECTION} {...props} />)
  return { ...utils, ...props }
}

describe('LifeCurveReflectionStep', () => {
  test('pose les six questions dans l’ordre avec les réponses en cours', () => {
    renderStep()
    expect(screen.getByText('Exploitons vos réponses')).toBeInTheDocument()
    const answers = screen.getAllByRole('textbox')
    expect(answers).toHaveLength(6)
    expect(answers[0]).toHaveValue('En vagues')
    expect(screen.getByText('Quelle est la forme de votre courbe de vie ?')).toBeInTheDocument()
    expect(screen.getByText('Est-elle cohérente avec votre parcours ?')).toBeInTheDocument()
  })

  test('met à jour la seule réponse modifiée', () => {
    const { onChange } = renderStep()
    fireEvent.change(screen.getAllByRole('textbox')[2], { target: { value: 'Forte' } })
    expect(onChange).toHaveBeenCalledWith({ ...REFLECTION, amplitude: 'Forte' })
  })

  test('revient en arrière ou finalise', async () => {
    const { user, onBack, onSubmit } = renderStep()
    await user.click(screen.getByRole('button', { name: 'Retour' }))
    expect(onBack).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: "Finaliser l'analyse" }))
    expect(onSubmit).toHaveBeenCalledOnce()
  })
})
