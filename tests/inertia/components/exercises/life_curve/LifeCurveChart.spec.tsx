import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import { LifeCurveChart } from '~/components/exercises/life_curve/LifeCurveChart'

const POINTS = [
  { year: 2010, satisfaction: 4, label: 'Stage' },
  { year: 2014, satisfaction: 8, label: 'Premier poste' },
  { year: 2019, satisfaction: 6, label: 'Reconversion' },
]

describe('LifeCurveChart', () => {
  const originalRect = HTMLElement.prototype.getBoundingClientRect

  beforeEach(() => {
    // jsdom ne mesure rien : on donne une taille au conteneur de recharts.
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList?.contains('recharts-responsive-container')) {
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: 800,
          bottom: 400,
          width: 800,
          height: 400,
          toJSON() {},
        }
      }
      return originalRect.call(this)
    }
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
  })

  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = originalRect
    vi.unstubAllGlobals()
  })

  test.each([[[]], [POINTS.slice(0, 1)]])(
    'invite à saisir tant qu’il y a moins de 2 points (%# point(s))',
    (points) => {
      render(<LifeCurveChart points={points} />)
      expect(
        screen.getByText('Ajoutez au moins 2 points pour visualiser votre courbe')
      ).toBeInTheDocument()
      expect(screen.getByTestId('life-curve-chart').querySelector('.recharts-line')).toBeNull()
    }
  )

  test('trace la courbe à partir de 2 points', async () => {
    render(<LifeCurveChart points={POINTS} />)
    const chart = screen.getByTestId('life-curve-chart')
    expect(
      screen.queryByText('Ajoutez au moins 2 points pour visualiser votre courbe')
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(chart.querySelector('.recharts-line-curve')?.getAttribute('d')).toBeTruthy()
    })
    expect(chart.querySelectorAll('.recharts-line-dot')).toHaveLength(3)
  })

  test('donne la courbe en texte, tracé masqué aux lecteurs d’écran (#243)', () => {
    render(<LifeCurveChart points={POINTS} />)
    expect(
      screen.getByText(
        'Courbe de vie de 2010 à 2019 : 3 points, 2 au-dessus et 1 au-dessous du niveau neutre (5/10).'
      )
    ).toBeInTheDocument()

    const list = within(screen.getByRole('list', { name: 'Points de la courbe' }))
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '2010 : Stage, satisfaction 4/10',
      '2014 : Premier poste, satisfaction 8/10',
      '2019 : Reconversion, satisfaction 6/10',
    ])

    const plot = screen.getByTestId('life-curve-chart').querySelector('.recharts-wrapper')!
    expect(plot.closest('[aria-hidden="true"]')).not.toBeNull()
    // Rien de focalisable dans une zone masquée.
    expect(plot.querySelector('[tabindex="0"]')).toBeNull()
  })
})
