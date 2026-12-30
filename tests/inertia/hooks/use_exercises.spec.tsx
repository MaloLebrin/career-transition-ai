import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { FLASH_ERROR_KEY, inertiaPost, useExercises } from '../../../inertia/hooks/use_exercises'
import { ExerciseType } from '../../../inertia/types'

type Outcome = 'success' | 'error' | 'cancelled' | 'flash-error'

const routerPost = vi.fn()
let nextOutcome: Outcome = 'success'

vi.mock('@inertiajs/react', () => ({
  router: {
    post: (url: string, data: unknown, options: any = {}) => {
      routerPost(url, data, options)
      if (nextOutcome === 'success') options.onSuccess?.({ props: { flash: {} } })
      // Erreur de domaine / exercice verrouillé : flash `error` + redirection (onSuccess).
      if (nextOutcome === 'flash-error') {
        options.onSuccess?.({ props: { flash: { error: 'Exercice verrouillé.' } } })
      }
      if (nextOutcome === 'error') options.onError?.({ data: 'invalide' })
      // Annulée / interrompue par une autre visite : ni onSuccess ni onError, seulement onFinish.
      options.onFinish?.({})
    },
  },
}))

const employee = {
  id: 1,
  organizationId: 10,
  name: 'Jean',
  email: 'jean@example.com',
  currentRole: 'Dev',
  skills: [],
  experiences: [],
  educations: [],
  status: 'active' as const,
  onboarded: true,
  exercises: [],
  plan: [
    {
      id: 1,
      title: 'Step',
      description: '',
      dueDate: '',
      completed: false,
      associatedExercises: [ExerciseType.DISC],
    },
  ],
} as any

const CANDIDATE_BASE = '/dashboard/candidat/exercises'
const ADVISOR_BASE = '/dashboard/conseiller/employees/1/exercises'

describe('inertiaPost (#170)', () => {
  beforeEach(() => {
    routerPost.mockClear()
    nextOutcome = 'success'
  })

  test('résout « success » et relaie les callbacks', async () => {
    const onSuccess = vi.fn()
    const onFinish = vi.fn()
    await expect(inertiaPost('/x', {}, { onSuccess, onFinish })).resolves.toEqual({
      status: 'success',
    })
    expect(onSuccess).toHaveBeenCalled()
    expect(onFinish).toHaveBeenCalled()
  })

  test('résout « error » avec les erreurs de validation', async () => {
    nextOutcome = 'error'
    await expect(inertiaPost('/x', {})).resolves.toEqual({
      status: 'error',
      errors: { data: 'invalide' },
    })
  })

  test('une redirection avec flash `error` est un échec, pas un succès', async () => {
    nextOutcome = 'flash-error'
    await expect(inertiaPost('/x', {})).resolves.toEqual({
      status: 'error',
      errors: { [FLASH_ERROR_KEY]: 'Exercice verrouillé.' },
    })
  })

  test('une visite annulée résout la promesse au lieu de la laisser en attente', async () => {
    nextOutcome = 'cancelled'
    await expect(inertiaPost('/x', {})).resolves.toEqual({ status: 'cancelled' })
  })
})

describe('useExercises (#170)', () => {
  const onComplete = vi.fn()

  beforeEach(() => {
    routerPost.mockClear()
    onComplete.mockReset()
    nextOutcome = 'success'
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test.each([CANDIDATE_BASE, ADVISOR_BASE])(
    'saveDraft envoie une visite asynchrone sur %s',
    async (basePath) => {
      const { result } = renderHook(() => useExercises({ employee, basePath, onComplete }))

      let saved: boolean | undefined
      await act(async () => {
        saved = await result.current.saveDraft(ExerciseType.DISC, { foo: 'bar' })
      })

      expect(saved).toBe(true)
      expect(routerPost).toHaveBeenCalledWith(
        `${basePath}/disc/draft`,
        expect.objectContaining({ type: ExerciseType.DISC, employeeId: '1', data: { foo: 'bar' } }),
        expect.objectContaining({ async: true, preserveState: true, preserveScroll: true })
      )
      expect(result.current.isSavingDraft).toBe(false)
    }
  )

  test('newAttempt n’est envoyé que sur demande (#217)', async () => {
    const { result } = renderHook(() =>
      useExercises({ employee, basePath: CANDIDATE_BASE, onComplete })
    )
    await act(async () => {
      await result.current.saveDraft(ExerciseType.DISC, { foo: 1 })
      await result.current.saveDraft(ExerciseType.DISC, { foo: 2 }, { newAttempt: true })
    })
    const [first, second] = routerPost.mock.calls as unknown as [string, object][]
    expect(first[1]).not.toHaveProperty('newAttempt')
    expect(second[1]).toMatchObject({ data: { foo: 2 }, newAttempt: true })
  })

  test.each<Outcome>(['error', 'cancelled', 'flash-error'])(
    'saveDraft %s : résout false (le brouillon sera renvoyé)',
    async (outcome) => {
      nextOutcome = outcome
      const { result } = renderHook(() =>
        useExercises({ employee, basePath: CANDIDATE_BASE, onComplete })
      )
      let saved: boolean | undefined
      await act(async () => {
        saved = await result.current.saveDraft(ExerciseType.DISC, {})
      })
      expect(saved).toBe(false)
    }
  )

  test('sans candidat, rien n’est envoyé et les deux enregistrements résolvent false', async () => {
    const { result } = renderHook(() =>
      useExercises({ employee: null, basePath: CANDIDATE_BASE, onComplete })
    )
    let draft: boolean | undefined
    let saved: boolean | undefined
    await act(async () => {
      draft = await result.current.saveDraft(ExerciseType.DISC, {})
      saved = await result.current.saveResult(ExerciseType.DISC, {}, 60)
    })
    expect(draft).toBe(false)
    expect(saved).toBe(false)
    expect(routerPost).not.toHaveBeenCalled()
  })

  test('saveResult envoie le résultat (visite synchrone) puis onComplete', async () => {
    const { result } = renderHook(() =>
      useExercises({ employee, basePath: CANDIDATE_BASE, onComplete })
    )

    let saved: boolean | undefined
    await act(async () => {
      saved = await result.current.saveResult(ExerciseType.DISC, { D: 10 }, 60)
    })

    expect(saved).toBe(true)
    const [url, data, options] = routerPost.mock.calls[0]
    expect(url).toBe(`${CANDIDATE_BASE}/disc/result`)
    expect(data).toEqual(
      expect.objectContaining({
        type: ExerciseType.DISC,
        status: 'completed',
        duration: 60,
        data: { D: 10 },
        plan: [expect.objectContaining({ id: 1, completed: true })],
      })
    )
    // Ni score ni analyse : calculés côté serveur (#168).
    expect(data).not.toHaveProperty('quantitativeScore')
    expect(data).not.toHaveProperty('qualitativeAnalysis')
    expect(options.async).toBeUndefined()
    // En cas d'échec, l'exercice reste à l'écran tel quel.
    expect(options).toEqual(expect.objectContaining({ preserveState: true }))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(result.current.isAnalyzing).toBe(false)
  })

  test('la date envoyée est le jour à Paris, pas en UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 3 juin, 00 h 30 à Paris = 2 juin, 22 h 30 UTC.
    vi.setSystemTime(new Date('2026-06-02T22:30:00Z'))
    const { result } = renderHook(() =>
      useExercises({ employee, basePath: CANDIDATE_BASE, onComplete })
    )
    await act(async () => {
      await result.current.saveResult(ExerciseType.DISC, {}, 60)
    })
    expect(routerPost.mock.calls[0][1]).toEqual(expect.objectContaining({ date: '2026-06-03' }))
  })

  test.each<Outcome>(['error', 'cancelled', 'flash-error'])(
    'saveResult %s : false, pas de onComplete et l’écran d’attente se ferme',
    async (outcome) => {
      nextOutcome = outcome
      const { result } = renderHook(() =>
        useExercises({ employee, basePath: CANDIDATE_BASE, onComplete })
      )

      let saved: boolean | undefined
      await act(async () => {
        saved = await result.current.saveResult(ExerciseType.DISC, {}, 60)
      })

      expect(saved).toBe(false)
      expect(onComplete).not.toHaveBeenCalled()
      await waitFor(() => expect(result.current.isAnalyzing).toBe(false))
    }
  )
})
