import { beforeEach, describe, expect, test, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { useEffect, useState } from 'react'

import { ExerciseSession } from '~/components/exercises/ExerciseSession'
import { useExerciseDraft } from '~/hooks/use_exercise_draft'
import { EXERCISE_DRAFT_ORIGINS } from '#shared/constants/exercises'
import { renderWithUser } from '../../support/render'

/**
 * Règle « refaire un exercice terminé » (#217), avec un outil minimal branché sur le vrai
 * `useExerciseDraft` : ouverture sans écriture, tentative à part, « Recommencer » confirmé,
 * et aucun enregistrement annoncé à tort.
 */

const { COMPLETED, ATTEMPT, DRAFT } = EXERCISE_DRAFT_ORIGINS
const saveDraft = vi.fn()
const saveResult = vi.fn()

function Tool(props: any) {
  const [text, setText] = useState('')
  const [id] = useState(() => Math.random())
  const draft = useExerciseDraft({ text }, props.onSaveDraft, {
    initialDraftPromise: props.initialDraftPromise,
    onHydrate: (data) => setText(data?.text ?? ''),
  })
  useEffect(() => () => draft.flush(), [])
  return (
    <div data-testid="tool" data-id={id}>
      <input aria-label="Réponse" value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={draft.flush}>Envoyer</button>
      <button onClick={() => void draft.submit(() => props.onSave({ text }, 5))}>Valider</button>
      {props.onRestart && <button onClick={props.onRestart}>Repartir</button>}
    </div>
  )
}

async function open(origin: string | null, text = 'ancienne réponse') {
  const initialDraft = origin ? ({ origin, data: { text } } as any) : null
  const utils = renderWithUser(
    <ExerciseSession initialDraft={initialDraft} saveDraft={saveDraft} saveResult={saveResult}>
      {(tool) => <Tool {...tool} />}
    </ExerciseSession>
  )
  await act(async () => {})
  return utils
}

const answer = () => screen.getByLabelText('Réponse')
const confirmRestart = async (user: any) => {
  await user.click(screen.getByRole('button', { name: 'Recommencer' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Recommencer' }))
}

beforeEach(() => {
  saveDraft.mockReset().mockResolvedValue(true)
  saveResult.mockReset().mockResolvedValue(true)
})

describe('ExerciseSession', () => {
  test('ouvrir puis quitter un exercice terminé n’enregistre rien', async () => {
    const { unmount } = await open(COMPLETED)
    expect(answer()).toHaveValue('ancienne réponse')
    expect(screen.getByRole('status')).toHaveTextContent('Exercice terminé')
    unmount()
    expect(saveDraft).not.toHaveBeenCalled()
  })

  test('premier passage : ni bandeau ni option de tentative', async () => {
    const { user } = await open(null)
    expect(screen.queryByRole('button', { name: 'Recommencer' })).not.toBeInTheDocument()
    await user.type(answer(), 'a')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({ text: 'a' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  test('modifier un exercice terminé ouvre une tentative une seule fois', async () => {
    const { user } = await open(COMPLETED, 'a')
    await user.type(answer(), 'b')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(saveDraft).toHaveBeenLastCalledWith({ text: 'ab' }, { newAttempt: true })
    expect(screen.getByRole('status')).toHaveTextContent('Nouvelle tentative en cours')

    await user.type(answer(), 'c')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(saveDraft).toHaveBeenLastCalledWith({ text: 'abc' })
  })

  test('« Recommencer » demande confirmation ; annuler ne change rien', async () => {
    const { user } = await open(COMPLETED)
    await user.click(screen.getByRole('button', { name: 'Recommencer' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Votre résultat terminé et son analyse restent en place'
    )
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(answer()).toHaveValue('ancienne réponse')
    expect(saveDraft).not.toHaveBeenCalled()
  })

  test('confirmé : tentative vide enregistrée, outil neuf, ancienne saisie jamais renvoyée', async () => {
    const { user } = await open(COMPLETED)
    const before = screen.getByTestId('tool').dataset.id
    await user.type(answer(), ' en attente')
    await confirmRestart(user)

    expect(answer()).toHaveValue('')
    expect(screen.getByTestId('tool').dataset.id).not.toBe(before)
    expect(screen.getByRole('status')).toHaveTextContent('Nouvelle tentative en cours')
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({}, { newAttempt: true })

    await user.type(answer(), 'neuf')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(saveDraft).toHaveBeenLastCalledWith({ text: 'neuf' })
  })

  test('remise à zéro refusée : message, saisie gardée et enregistrement repris', async () => {
    const { user } = await open(COMPLETED)
    saveDraft.mockResolvedValueOnce(false)
    await confirmRestart(user)
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(
      'n’a pas pu être remis à zéro'
    )
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(answer()).toHaveValue('ancienne réponse')
    expect(screen.getByRole('status')).toHaveTextContent('Exercice terminé')

    await user.type(answer(), '!')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(saveDraft).toHaveBeenLastCalledWith({ text: 'ancienne réponse!' }, { newAttempt: true })
  })

  test('un brouillon refusé est affiché, et l’alerte part au succès suivant', async () => {
    const { user } = await open(ATTEMPT, 'a')
    saveDraft.mockResolvedValueOnce(false)
    await user.type(answer(), 'b')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(screen.getByRole('alert')).toHaveTextContent('ne sont pas enregistrées')

    await user.type(answer(), 'c')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('valider attend le brouillon en route : il n’arrive jamais après le résultat', async () => {
    const { user } = await open(COMPLETED, 'a')
    let release!: (saved: boolean) => void
    saveDraft.mockReturnValueOnce(new Promise((resolve) => (release = resolve)))
    await user.type(answer(), 'b')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))
    await user.click(screen.getByRole('button', { name: 'Valider' }))
    expect(saveResult).not.toHaveBeenCalled()
    await act(async () => release(true))
    expect(saveResult).toHaveBeenCalledWith({ text: 'ab' }, 5)
  })

  test('premier passage : l’outil peut demander à repartir de zéro, avec confirmation', async () => {
    const { user } = await open(DRAFT)
    await user.click(screen.getByRole('button', { name: 'Repartir' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Les réponses déjà saisies seront effacées'
    )
    await user.click(screen.getByRole('button', { name: 'Recommencer' }))
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({})
    expect(answer()).toHaveValue('')
  })
})
