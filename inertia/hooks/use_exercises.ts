import { todayInAppTimeZone, formatInAppTimeZone } from '#shared/helpers/date'
import { buildCompletedPlanPayload, buildExerciseEndpoint } from '#shared/helpers/exercise_hooks'
import { router } from '@inertiajs/react'
import { useCallback, useRef, useState } from 'react'
import { flashedError } from '~/helpers/flash_outcome'
import { Employee } from '~/types/employee'
import { EXERCISES_WITH_INERTIA_DRAFT, EXERCISE_SLUGS } from '../config/exercises'
import { ExerciseDraft, ExerciseType } from '../types'

type RequestPayload = NonNullable<Parameters<typeof router.post>[1]>
type PostOptions = NonNullable<Parameters<typeof router.post>[2]>

/** Clé d'erreur quand le serveur refuse par un flash `error` + redirection. */
export const FLASH_ERROR_KEY = 'flash'

export type InertiaPostOutcome =
  | { status: 'success' }
  | { status: 'error'; errors: Record<string, string> }
  | { status: 'cancelled' }

/**
 * `router.post` en promesse (#170). La promesse se résout toujours dans `onFinish` :
 * une visite annulée ou interrompue ne la laisse jamais en attente. Une redirection
 * qui porte un flash `error` (erreur de domaine, exercice verrouillé) est un échec.
 */
export function inertiaPost(
  url: string,
  data: RequestPayload,
  options: PostOptions = {}
): Promise<InertiaPostOutcome> {
  return new Promise((resolve) => {
    let outcome: InertiaPostOutcome = { status: 'cancelled' }
    router.post(url, data, {
      ...options,
      onSuccess: (page) => {
        const error = flashedError(page)
        outcome = error
          ? { status: 'error', errors: { [FLASH_ERROR_KEY]: error } }
          : { status: 'success' }
        return options.onSuccess?.(page)
      },
      onError: (errors) => {
        outcome = { status: 'error', errors }
        options.onError?.(errors)
      },
      onFinish: (visit) => {
        options.onFinish?.(visit)
        resolve(outcome)
      },
    })
  })
}

export type SaveExerciseDraftOptions = {
  /** Exercice terminé : ouvre une nouvelle tentative, à part du résultat (#217). */
  newAttempt?: boolean
}

export type UseExercisesOptions = {
  employee: Employee | null
  /** Ex. `/dashboard/candidat/exercises` ou `/dashboard/conseiller/employees/:id/exercises`. */
  basePath: string
  onComplete: () => Promise<void> | void
}

/**
 * Enregistrement des exercices (brouillon et résultat final), candidat comme
 * conseiller : seul `basePath` change (#170). `saveDraft` et `saveResult`
 * résolvent `true` seulement si le serveur a enregistré.
 */
export function useExercises({ employee, basePath, onComplete }: UseExercisesOptions) {
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const draftsInFlight = useRef(0)

  const saveDraft = useCallback(
    async (
      type: ExerciseType,
      data: unknown,
      options: SaveExerciseDraftOptions = {}
    ): Promise<boolean> => {
      const slug = EXERCISE_SLUGS[type]
      if (!employee || !slug || !EXERCISES_WITH_INERTIA_DRAFT.has(type)) return false

      const draft: ExerciseDraft = {
        employeeId: String(employee.id),
        type,
        lastUpdated: new Date().toISOString(),
        data,
      }
      draftsInFlight.current += 1
      setIsSavingDraft(true)
      // Visite asynchrone : un brouillon n'interrompt jamais le résultat final ni une navigation.
      const outcome = await inertiaPost(
        buildExerciseEndpoint(basePath, slug, 'draft'),
        { ...draft, ...(options.newAttempt ? { newAttempt: true } : {}) },
        { async: true, preserveScroll: true, preserveState: true }
      )
      draftsInFlight.current -= 1
      if (draftsInFlight.current === 0) setIsSavingDraft(false)
      return outcome.status === 'success'
    },
    [employee, basePath]
  )

  const saveResult = useCallback(
    async (type: ExerciseType, data: unknown, duration: number): Promise<boolean> => {
      const slug = EXERCISE_SLUGS[type]
      if (!employee || !slug) return false

      setIsAnalyzing(true)
      const now = formatInAppTimeZone(new Date(), {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
      const outcome = await inertiaPost(
        buildExerciseEndpoint(basePath, slug, 'result'),
        {
          type,
          status: 'completed',
          date: todayInAppTimeZone(),
          duration,
          data: data as never,
          plan: buildCompletedPlanPayload(employee.plan ?? [], type, now),
        },
        // En cas d'échec (429, erreur de domaine), l'exercice reste à l'écran tel quel.
        { preserveState: true, preserveScroll: true }
      )
      try {
        if (outcome.status === 'success') await onComplete()
      } finally {
        setIsAnalyzing(false)
      }
      return outcome.status === 'success'
    },
    [employee, basePath, onComplete]
  )

  return { isAnalyzing, isSavingDraft, saveResult, saveDraft }
}
