import { describe, test, expect, vi } from 'vitest'
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ValuesTool from '../../../inertia/components/exercises/ValuesTool'
import { SCHWARTZ_VALUES } from '../../../inertia/constants/values'

describe('ValuesTool', () => {
  test('affiche l’intro, le portrait et la situation, et permet de classer une valeur', () => {
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()

    const { unmount } = render(<ValuesTool onSave={onSave} onSaveDraft={onSaveDraft} />)

    expect(screen.getByText(/Classement des valeurs/i)).toBeInTheDocument()
    expect(screen.getByText(/portrait et la situation/i)).toBeInTheDocument()

    for (const value of SCHWARTZ_VALUES) {
      expect(screen.getByText(value.situation)).toBeInTheDocument()
      expect(screen.getByText(value.portrait)).toBeInTheDocument()
      expect(screen.getByText(value.definition)).toBeInTheDocument()
    }

    const first = SCHWARTZ_VALUES[0]
    act(() => {
      screen.getByText(first.label).closest('button')!.click()
    })

    // Brouillon différé (#170) : rien n'est encore parti.
    expect(onSaveDraft).not.toHaveBeenCalled()
    expect(screen.getByText(/Votre hiérarchie \(1\/10\)/i)).toBeInTheDocument()

    const ranked = screen.getByTestId(`ranked-value-${first.label}`)
    expect(within(ranked).getByText(first.definition)).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()

    // Le brouillon en attente part en quittant l'exercice.
    unmount()
    expect(onSaveDraft).toHaveBeenCalledTimes(1)
    expect(onSaveDraft).toHaveBeenCalledWith(
      expect.objectContaining({ selectedValues: [first.label], step: 1 })
    )
  })

  test('allows reordering ranked values via drag and drop', () => {
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()

    render(<ValuesTool onSave={onSave} onSaveDraft={onSaveDraft} />)

    act(() => {
      const b0 = screen.getByText(SCHWARTZ_VALUES[0].label).closest('button')
      expect(b0).toBeTruthy()
      b0!.click()
    })
    act(() => {
      const b1 = screen.getByText(SCHWARTZ_VALUES[1].label).closest('button')
      expect(b1).toBeTruthy()
      b1!.click()
    })

    const items = Array.from(
      document.querySelectorAll('[data-testid^="ranked-value-"]')
    ) as HTMLElement[]
    expect(items.length).toBeGreaterThanOrEqual(2)
    const first = items[0]
    const second = items[1]

    fireEvent.dragStart(second)
    fireEvent.dragOver(first)
    fireEvent.drop(first)

    const after = Array.from(
      document.querySelectorAll('[data-testid^="ranked-value-"]')
    ) as HTMLElement[]
    expect(after[0].getAttribute('data-testid')).toEqual(second.getAttribute('data-testid'))
  })
})

describe('ValuesTool — parcours complet', () => {
  async function rankAll(user: ReturnType<typeof userEvent.setup>) {
    for (const value of SCHWARTZ_VALUES) {
      await user.click(screen.getByText(value.label).closest('button')!)
    }
  }

  test('« Enregistrer » abandonne le brouillon en attente : aucun POST de brouillon après le résultat (#170)', () => {
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()
    const { unmount } = render(<ValuesTool onSave={onSave} onSaveDraft={onSaveDraft} />)

    for (const value of SCHWARTZ_VALUES) {
      fireEvent.click(screen.getByText(value.label).closest('button')!)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Suivant : Figures marquantes' }))
    fireEvent.change(screen.getAllByPlaceholderText('Nom de la personne')[0], {
      target: { value: 'Simone Veil' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer mon profil de valeurs' }))
    unmount()

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('« Enregistrer » refusé (429, erreur) : le travail non enregistré part en brouillon (#170)', async () => {
    const onSave = vi.fn().mockResolvedValue(false)
    const onSaveDraft = vi.fn()
    render(<ValuesTool onSave={onSave} onSaveDraft={onSaveDraft} />)

    for (const value of SCHWARTZ_VALUES) {
      fireEvent.click(screen.getByText(value.label).closest('button')!)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Suivant : Figures marquantes' }))
    fireEvent.change(screen.getAllByPlaceholderText('Nom de la personne')[0], {
      target: { value: 'Simone Veil' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer mon profil de valeurs' }))

    await waitFor(() =>
      expect(onSaveDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          step: 2,
          peopleExercise: expect.arrayContaining([
            expect.objectContaining({ name: 'Simone Veil' }),
          ]),
        })
      )
    )
    expect(onSave).toHaveBeenCalledTimes(1)
    // Toujours à l'écran : l'utilisateur peut réessayer.
    expect(screen.getAllByPlaceholderText('Nom de la personne')[0]).toHaveValue('Simone Veil')
  })

  test('retirer une valeur classée la remet dans la liste à classer', async () => {
    const user = userEvent.setup()
    render(<ValuesTool onSave={vi.fn()} onSaveDraft={vi.fn()} />)

    await user.click(screen.getByText(SCHWARTZ_VALUES[2].label).closest('button')!)
    expect(screen.getByText('Valeurs à classer (9)')).toBeInTheDocument()

    const ranked = screen.getByTestId(`ranked-value-${SCHWARTZ_VALUES[2].label}`)
    await user.click(within(ranked).getByRole('button'))

    expect(screen.getByText('Valeurs à classer (10)')).toBeInTheDocument()
    expect(screen.getByText(/Votre hiérarchie \(0\/10\)/)).toBeInTheDocument()
  })

  test('un glisser-déposer hors d’une valeur classée ne change pas l’ordre', () => {
    render(<ValuesTool onSave={vi.fn()} onSaveDraft={vi.fn()} />)
    fireEvent.click(screen.getByText(SCHWARTZ_VALUES[0].label).closest('button')!)
    fireEvent.click(screen.getByText(SCHWARTZ_VALUES[1].label).closest('button')!)

    const first = screen.getByTestId(`ranked-value-${SCHWARTZ_VALUES[0].label}`)
    fireEvent.dragStart(first)
    fireEvent.drop(first.parentElement!)
    fireEvent.dragEnd(first)
    fireEvent.dragStart(first)
    fireEvent.drop(first)

    const order = screen.getAllByTestId(/^ranked-value-/).map((el) => el.dataset.testid)
    expect(order).toEqual([
      `ranked-value-${SCHWARTZ_VALUES[0].label}`,
      `ranked-value-${SCHWARTZ_VALUES[1].label}`,
    ])
  })

  test('après 10 valeurs, passe aux figures d’inspiration et enregistre le tout', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onSaveDraft = vi.fn()
    render(<ValuesTool onSave={onSave} onSaveDraft={onSaveDraft} />)

    expect(screen.queryByRole('button', { name: /Suivant/ })).not.toBeInTheDocument()
    await rankAll(user)
    await user.click(screen.getByRole('button', { name: 'Suivant : Figures marquantes' }))

    expect(screen.getByText("Les Figures d'Inspiration")).toBeInTheDocument()
    const names = screen.getAllByPlaceholderText('Nom de la personne')
    const values = screen.getAllByPlaceholderText(/Quelles valeurs cette personne/)
    expect(names).toHaveLength(3)

    await user.type(names[0], 'Marie Curie')
    await user.type(values[0], 'Persévérance')
    await user.type(names[2], 'Mandela')

    // Toute la saisie part en un ou deux brouillons différés, jamais un par frappe (#170).
    await waitFor(
      () =>
        expect(onSaveDraft).toHaveBeenLastCalledWith(
          expect.objectContaining({
            step: 2,
            selectedValues: SCHWARTZ_VALUES.map((v) => v.label),
          })
        ),
      { timeout: 4000 }
    )
    expect(onSaveDraft.mock.calls.length).toBeLessThanOrEqual(3)

    await user.click(screen.getByRole('button', { name: 'Retour au classement' }))
    await user.click(screen.getByRole('button', { name: 'Suivant : Figures marquantes' }))
    expect(screen.getAllByPlaceholderText('Nom de la personne')[0]).toHaveValue('Marie Curie')

    await user.click(screen.getByRole('button', { name: 'Enregistrer mon profil de valeurs' }))
    expect(onSave).toHaveBeenCalledWith(
      {
        selectedValues: SCHWARTZ_VALUES.map((v) => v.label),
        peopleExercise: [
          { name: 'Marie Curie', values: 'Persévérance' },
          { name: '', values: '' },
          { name: 'Mandela', values: '' },
        ],
      },
      expect.any(Number)
    )
  })

  test('restaure un brouillon à l’étape 2', async () => {
    const draft = {
      data: {
        selectedValues: SCHWARTZ_VALUES.map((v) => v.label),
        peopleExercise: [
          { name: 'Gandhi', values: 'Paix' },
          { name: '', values: '' },
          { name: '', values: '' },
        ],
        step: 2,
      },
    }
    render(
      <ValuesTool
        onSave={vi.fn()}
        onSaveDraft={vi.fn()}
        initialDraftPromise={Promise.resolve(draft as never)}
      />
    )
    expect(await screen.findByDisplayValue('Gandhi')).toBeInTheDocument()
  })

  test('brouillon partiel : valeurs par défaut et étape 1', async () => {
    render(
      <ValuesTool
        onSave={vi.fn()}
        onSaveDraft={vi.fn()}
        initialDraftPromise={Promise.resolve({ data: {} } as never)}
      />
    )
    await waitFor(() => expect(screen.getByText(/Votre hiérarchie \(0\/10\)/)).toBeInTheDocument())
  })
})
