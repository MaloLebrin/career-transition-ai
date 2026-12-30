import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import DISCTool from '../../../../inertia/components/exercises/DISCTool'

describe('DISCTool prefill', () => {
  test('reprend les réponses du brouillon au bloc enregistré', async () => {
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()

    render(
      <DISCTool
        onSave={onSave}
        onSaveDraft={onSaveDraft}
        initialDraftPromise={Promise.resolve({
          data: {
            selections: {
              0: { most: 'D', least: 'S' },
            },
            currentIdx: 0,
          },
        })}
      />
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Suivant' })).toBeEnabled()
    })
  })

  test('« Recommencer » de la synthèse passe par l’écran, seulement s’il le propose', async () => {
    const user = userEvent.setup()
    const onRestart = vi.fn()
    const selections = Object.fromEntries(
      Array.from({ length: 24 }, (_, i) => [i, { most: 'D' as const, least: 'S' as const }])
    )
    const build = (restart?: () => void) => (
      <DISCTool
        onSave={vi.fn()}
        onSaveDraft={vi.fn()}
        onRestart={restart}
        initialDraftPromise={Promise.resolve({ data: { selections } })}
      />
    )
    const { rerender } = render(build(onRestart))
    await user.click(await screen.findByRole('button', { name: 'Recommencer' }))
    expect(onRestart).toHaveBeenCalledOnce()
    // Rien n'est effacé avant la confirmation.
    expect(screen.getByText('Dominante')).toBeInTheDocument()

    rerender(build())
    expect(screen.queryByRole('button', { name: 'Recommencer' })).not.toBeInTheDocument()
  })
})
