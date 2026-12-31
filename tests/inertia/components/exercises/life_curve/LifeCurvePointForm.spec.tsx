import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import type { LifeCurvePoint } from '#shared/types/exercise/tool'
import { LifeCurvePointForm } from '~/components/exercises/life_curve/LifeCurvePointForm'
import { renderWithUser } from '../../../support/render'

const NEW_POINT: LifeCurvePoint = { year: 2020, satisfaction: 5, label: '' }

function renderForm(points: LifeCurvePoint[] = []) {
  const props = { onChange: vi.fn(), onAdd: vi.fn(), onRemove: vi.fn() }
  const utils = renderWithUser(
    <LifeCurvePointForm newPoint={NEW_POINT} points={points} {...props} />
  )
  return { ...utils, ...props }
}

describe('LifeCurvePointForm', () => {
  test('affiche le point en cours de saisie', () => {
    renderForm()
    expect(screen.getByText('Ajouter un point clé')).toBeInTheDocument()
    expect(screen.getByRole('spinbutton')).toHaveValue(2020)
    expect(screen.getByText('5/10')).toBeInTheDocument()
  })

  test('remonte chaque champ modifié avec le reste du point', () => {
    const { onChange } = renderForm()
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2012' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...NEW_POINT, year: 2012 })

    fireEvent.change(screen.getByPlaceholderText('Ex: Premier poste chez...'), {
      target: { value: 'Stage' },
    })
    expect(onChange).toHaveBeenLastCalledWith({ ...NEW_POINT, label: 'Stage' })

    fireEvent.change(screen.getByRole('slider'), { target: { value: '8' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...NEW_POINT, satisfaction: 8 })
  })

  test('champs et suppression ont un nom accessible (#243)', async () => {
    const { user, onRemove } = renderForm([
      { year: 2010, satisfaction: 4, label: 'Stage' },
      { year: 2014, satisfaction: 8, label: 'Premier poste' },
    ])
    expect(screen.getByRole('spinbutton', { name: 'Année' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Événement / Période' })).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Satisfaction' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Supprimer le point 2010 : Stage' }))
    expect(onRemove).toHaveBeenCalledWith(0)
  })

  test('ajoute le point au clic', async () => {
    const { user, onAdd } = renderForm()
    await user.click(screen.getByRole('button', { name: 'Ajouter au graphique' }))
    expect(onAdd).toHaveBeenCalledOnce()
  })

  test('liste les points et supprime par index', async () => {
    const { user, onRemove } = renderForm([
      { year: 2010, satisfaction: 4, label: 'Stage' },
      { year: 2014, satisfaction: 8, label: 'Premier poste' },
    ])
    expect(screen.getByText('Stage')).toBeInTheDocument()
    expect(screen.getByText('Premier poste')).toBeInTheDocument()

    const buttons = screen.getAllByRole('button')
    // Dernier bouton : suppression du second point.
    await user.click(buttons[buttons.length - 1])
    expect(onRemove).toHaveBeenCalledWith(1)
  })

  test('masque la liste sans point', () => {
    renderForm()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
})
