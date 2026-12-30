import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import DISCTool from '../../../../inertia/components/exercises/DISCTool'

function makeSelections(count: number, most: 'D' | 'I' | 'S' | 'C', least: 'D' | 'I' | 'S' | 'C') {
  const selections: Record<number, { most: any; least: any }> = {}
  for (let i = 0; i < count; i += 1) {
    selections[i] = { most, least }
  }
  return selections
}

describe('DISCTool results', () => {
  test('shows results screen then calls onSave when user saves', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()

    // DISC has 24 blocks in the new questionnaire.
    const blocksCount = 24
    const withoutLast = makeSelections(blocksCount - 1, 'D', 'C')

    render(
      <DISCTool
        onSave={onSave}
        onSaveDraft={onSaveDraft}
        initialDraftPromise={Promise.resolve({
          data: { selections: withoutLast, currentIdx: blocksCount - 1 },
        })}
      />
    )

    expect(await screen.findByText('Étape 24 / 24')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: "C'est moi" })[0])
    await user.click(screen.getAllByRole('button', { name: 'Pas du tout' })[1])

    await user.click(screen.getByRole('button', { name: 'Voir mon profil' }))

    expect(await screen.findByText('Dominante')).toBeInTheDocument()
    // La roue DISC apparaît dès l'aperçu, avant l'enregistrement.
    expect(screen.getByTestId('disc-wheel')).toBeInTheDocument()
    expect(screen.getByTestId('disc-wheel-reading')).toHaveTextContent('zone Promoteur')
    expect(screen.getByRole('button', { name: 'Enregistrer mon profil' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Enregistrer mon profil' }))

    expect(onSave).toHaveBeenCalledTimes(1)
    const payload = onSave.mock.calls[0]?.[0]
    expect(payload.version).toBe(2)
    expect(payload.dominant).toBe('D')
    expect(payload.secondary).toBeDefined()
    expect(payload.D).toBeGreaterThanOrEqual(0)
    expect(payload.D).toBeLessThanOrEqual(100)
  })
})
