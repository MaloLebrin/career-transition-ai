import { describe, test, expect, vi } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import MotivationTool from '../../../inertia/components/exercises/MotivationTool'
import { MOTIVATIONS } from '../../../inertia/constants/motivations'
import { emptyMotivationMatrix } from '../../../shared/helpers/exercise/motivation_resume'

describe('MotivationTool', () => {
  test('renders intro screen and starts exercise', async () => {
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()

    render(<MotivationTool onSave={onSave} onSaveDraft={onSaveDraft} />)

    expect(screen.getByText('Matrice des Motivations')).toBeInTheDocument()
    expect(screen.getByText(/Comparez les 22 leviers d'engagement un par un/i)).toBeInTheDocument()

    const startButton = screen.getByRole('button', { name: /Commencer l'analyse/i })

    await act(async () => {
      startButton.click()
    })

    // Après démarrage, on doit voir la question principale
    await waitFor(() => {
      expect(screen.getByText(/Lequel est le plus important pour vous/i)).toBeInTheDocument()
    })

    // Chaque option du duel montre sa définition au moment du choix
    expect(screen.getByText(MOTIVATIONS[0].definition)).toBeInTheDocument()
    expect(screen.getByText(MOTIVATIONS[1].definition)).toBeInTheDocument()
  })

  test('records a decision and saves draft when started', async () => {
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()

    const { unmount } = render(<MotivationTool onSave={onSave} onSaveDraft={onSaveDraft} />)

    // Démarrer l'exercice
    const startButton = screen.getByRole('button', { name: /Commencer l'analyse/i })
    await act(async () => {
      startButton.click()
    })

    // Cliquer sur la première option disponible
    const duelButtons = screen.getAllByRole('button')
    const firstOption = duelButtons[0]

    await act(async () => {
      firstOption.click()
    })

    // Brouillon différé (#170), envoyé au plus tard en quittant l'exercice.
    expect(onSaveDraft).not.toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
    unmount()
    expect(onSaveDraft).toHaveBeenCalledTimes(1)
    expect(onSaveDraft).toHaveBeenCalledWith(expect.objectContaining({ currentI: 0, currentJ: 2 }))
  })

  // Non-régression : un exercice terminé était repris comme un brouillon, d'où
  // « NaN% », « Duel NaN / 231 » et des options vides (puis un plantage).
  test('exercice terminé : écran d’accueil, puis un nouveau passage depuis le premier duel', async () => {
    const matrix = emptyMotivationMatrix().map((row, i) => row.map((_, j) => (j > i ? i : null)))
    const completed = Promise.resolve({
      data: { ranked: MOTIVATIONS.map((m) => m.label), scores: {}, matrix, step: 2 },
    } as any)

    render(
      <MotivationTool onSave={vi.fn()} onSaveDraft={vi.fn()} initialDraftPromise={completed} />
    )
    await act(async () => {
      await completed
    })

    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
    const start = screen.getByRole('button', { name: /Commencer l'analyse/i })
    await act(async () => {
      start.click()
    })
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByText(MOTIVATIONS[0].label)).toBeInTheDocument()
    expect(screen.getByText(MOTIVATIONS[1].label)).toBeInTheDocument()
  })

  test('brouillon sans position enregistrée : reprise au premier duel non joué', async () => {
    const matrix = emptyMotivationMatrix()
    matrix[0][1] = 0
    const draft = Promise.resolve({ data: { matrix } } as any)

    render(<MotivationTool onSave={vi.fn()} onSaveDraft={vi.fn()} initialDraftPromise={draft} />)
    await act(async () => {
      await draft
    })

    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
    expect(screen.getByText(MOTIVATIONS[0].label)).toBeInTheDocument()
    expect(screen.getByText(MOTIVATIONS[2].label)).toBeInTheDocument()
    expect(screen.getByText('Duel 2 / 231')).toBeInTheDocument()
  })

  test('dernier duel joué : enregistre les scores et le classement (#196)', async () => {
    // Tous les duels joués sauf le dernier ; le plus petit index gagne toujours.
    const matrix = emptyMotivationMatrix().map((row, i) => row.map((_, j) => (j > i ? i : null)))
    matrix[20][21] = null
    const draft = Promise.resolve({ data: { matrix, currentI: 20, currentJ: 21 } } as any)
    const onSave = vi.fn()

    render(<MotivationTool onSave={onSave} onSaveDraft={vi.fn()} initialDraftPromise={draft} />)
    await act(async () => {
      await draft
    })
    await act(async () => {
      screen.getByText(MOTIVATIONS[20].label).click()
    })

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    const [result] = onSave.mock.calls[0]
    const labels = MOTIVATIONS.map((m) => m.label)
    expect(result.ranked).toEqual(labels)
    expect(result.scores[labels[0]]).toBe(21)
    expect(result.scores[labels[20]]).toBe(1)
    expect(result.scores[labels[21]]).toBe(0)
  })
})
