import { describe, expect, test } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { Parallax } from '../../../../../inertia/components/ui/motion/Parallax'

describe('Parallax', () => {
  test('renders its children without offset under reduced motion', async () => {
    render(
      <Parallax className="relative" offset={60}>
        <p>Aperçu</p>
      </Parallax>
    )
    const wrapper = screen.getByText('Aperçu').parentElement
    expect(wrapper).toHaveClass('relative')
    // Le premier rendu reprend celui du serveur (hydratation), puis le décalage
    // retombe à zéro à la frame suivante, une fois la préférence lue.
    await waitFor(() => expect(wrapper?.style.transform ?? '').not.toMatch(/translateY\((?!0px\))/))
  })
})
