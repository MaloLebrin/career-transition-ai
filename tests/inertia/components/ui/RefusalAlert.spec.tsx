import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { RefusalAlert } from '~/components/ui/RefusalAlert'

describe('RefusalAlert', () => {
  test('annonce le motif du refus, rien sans message', () => {
    const { container, rerender } = render(<RefusalAlert message={null} />)
    expect(container).toBeEmptyDOMElement()

    rerender(<RefusalAlert message="Conversation introuvable." />)
    expect(screen.getByRole('alert')).toHaveTextContent('Conversation introuvable.')
  })
})
