import { EXERCISE_DRAFT_ORIGINS, type ExerciseDraftOrigin } from '#shared/constants/exercises'
import type { InitialDraftPromise } from '#shared/types/exercise/tool'
import { useCallback, useEffect, useRef, useState } from 'react'

/** Délai sans modification avant l'envoi du brouillon (#170). */
export const EXERCISE_DRAFT_DEBOUNCE_MS = 1500

/**
 * Attente maximale d'un brouillon modifié en continu : une saisie ininterrompue
 * est tout de même enregistrée toutes les 10 s (au plus 6 envois par minute).
 */
export const EXERCISE_DRAFT_MAX_WAIT_MS = 10_000

export type ExerciseDraftOptions<T> = {
  debounceMs?: number
  maxWaitMs?: number
  /** `false` : les modifications ne sont pas enregistrées (ex. étape hors brouillon). */
  enabled?: boolean
  /** Seule la première promesse reçue est lue : les pages en recréent une à chaque rendu. */
  initialDraftPromise?: InitialDraftPromise<T>
  /**
   * Appelée une seule fois quand le brouillon initial est connu (`null` sans brouillon).
   * L'état produit devient la référence : il n'est pas renvoyé au serveur.
   */
  onHydrate?: (data: Partial<T> | null, origin?: ExerciseDraftOrigin) => void
  /**
   * Champs de position (étape, question affichée). Dans un exercice terminé, les
   * parcourir ne commence pas une nouvelle tentative : rien n'est enregistré tant
   * qu'aucune réponse ne change (#217).
   */
  navigationKeys?: readonly (keyof T)[]
}

export type ExerciseDraftControls = {
  /** Le brouillon initial a été appliqué : l'enregistrement automatique est actif. */
  hydrated: boolean
  /** Envoie tout de suite le brouillon en attente. */
  flush: () => void
  /**
   * Suspend l'enregistrement automatique pendant l'envoi du résultat final : le
   * brouillon en attente est gardé mais n'est plus envoyé, pas même au démontage.
   */
  pause: () => void
  /** Reprend après un échec du résultat final et envoie aussitôt le brouillon gardé. */
  resume: () => void
  /**
   * Envoie le résultat final : brouillon suspendu pendant l'envoi, abandonné si le
   * résultat est enregistré, repris et envoyé si `send` échoue (`false` ou rejet).
   */
  submit: (send: () => void | boolean | Promise<void | boolean>) => Promise<boolean>
}

/** `false` (ou une promesse rejetée) : le brouillon n'a pas été enregistré. */
export type SaveExerciseDraft<T> = (data: T) => void | boolean | Promise<void | boolean>

type Pending<T> = { data: T; key: string }

/** Clé des réponses seules, sans les champs de position. */
function answersKeyOf<T>(data: T, navigationKeys: readonly (keyof T)[]): string {
  return JSON.stringify(data, (key, value) =>
    (navigationKeys as readonly string[]).includes(key) ? undefined : value
  )
}

/**
 * Enregistrement automatique d'un brouillon d'exercice (#170) : envoi différé
 * (`debounceMs`, plafonné par `maxWaitMs`), dédoublonné par clé JSON, hydratation
 * unique depuis `initialDraftPromise`. Le brouillon en attente part au démontage,
 * quand l'onglet est masqué ou fermé ; un envoi en échec est gardé et renvoyé.
 */
export function useExerciseDraft<T>(
  data: T,
  save: SaveExerciseDraft<T>,
  options: ExerciseDraftOptions<T> = {}
): ExerciseDraftControls {
  const {
    debounceMs = EXERCISE_DRAFT_DEBOUNCE_MS,
    maxWaitMs = EXERCISE_DRAFT_MAX_WAIT_MS,
    enabled = true,
    navigationKeys = [],
  } = options

  const saveRef = useRef(save)
  const dataRef = useRef(data)
  const onHydrateRef = useRef(options.onHydrate)
  const [initialDraftPromise] = useState(() => options.initialDraftPromise)
  const [hydrated, setHydrated] = useState(!initialDraftPromise)

  /** Dernier état confirmé par le serveur (ou état de référence après hydratation). */
  const confirmedKeyRef = useRef<string | null>(null)
  /** Brouillon en cours d'envoi. */
  const inFlightKeyRef = useRef<string | null>(null)
  const pendingRef = useRef<Pending<T> | null>(null)
  const pendingSinceRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pausedRef = useRef(false)
  /** Réponses d'un exercice terminé, tant qu'aucune n'a changé depuis l'ouverture. */
  const untouchedAnswersRef = useRef<string | null>(null)
  const openedCompletedRef = useRef(false)

  // Déclaré avant l'effet de planification : les refs sont à jour quand il s'exécute.
  useEffect(() => {
    saveRef.current = save
    dataRef.current = data
    onHydrateRef.current = options.onHydrate
  })

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  const dropPending = useCallback(() => {
    clearTimer()
    pendingRef.current = null
    pendingSinceRef.current = null
  }, [clearTimer])

  /** Ce que le serveur aura une fois les envois en cours terminés. */
  const expectedKey = useCallback(() => inFlightKeyRef.current ?? confirmedKeyRef.current, [])

  const flush = useCallback(() => {
    if (pausedRef.current) return
    const pending = pendingRef.current
    dropPending()
    if (!pending || pending.key === expectedKey()) return

    inFlightKeyRef.current = pending.key
    const settle = (saved: boolean) => {
      if (inFlightKeyRef.current === pending.key) inFlightKeyRef.current = null
      if (saved) {
        confirmedKeyRef.current = pending.key
        return
      }
      // Échec (429, réseau, visite annulée) : gardé pour le prochain envoi
      // (modification suivante, démontage, onglet masqué), sans relance en boucle.
      pendingRef.current ??= pending
    }
    try {
      Promise.resolve(saveRef.current(pending.data)).then(
        (result) => settle(result !== false),
        () => settle(false)
      )
    } catch {
      settle(false)
    }
  }, [dropPending, expectedKey])

  const pause = useCallback(() => {
    pausedRef.current = true
    clearTimer()
  }, [clearTimer])

  const resume = useCallback(() => {
    pausedRef.current = false
    flush()
  }, [flush])

  const submit = useCallback(
    async (send: () => void | boolean | Promise<void | boolean>) => {
      pause()
      let saved = false
      try {
        saved = (await send()) !== false
      } catch {
        saved = false
      }
      if (!saved) resume()
      return saved
    },
    [pause, resume]
  )

  // Hydratation unique : sans promesse, l'état initial sert directement de référence.
  useEffect(() => {
    if (!initialDraftPromise) {
      onHydrateRef.current?.(null)
      return
    }
    let cancelled = false
    initialDraftPromise
      .catch(() => null)
      .then((draft) => {
        if (cancelled) return
        openedCompletedRef.current = draft?.origin === EXERCISE_DRAFT_ORIGINS.COMPLETED
        onHydrateRef.current?.(draft?.data ?? null, draft?.origin)
        setHydrated(true)
      })
    return () => {
      cancelled = true
    }
  }, [initialDraftPromise])

  const key = JSON.stringify(data)
  useEffect(() => {
    if (!hydrated) return
    // Premier état après hydratation : il reflète ce que le serveur connaît déjà.
    if (confirmedKeyRef.current === null) {
      confirmedKeyRef.current = key
      if (openedCompletedRef.current) {
        untouchedAnswersRef.current = answersKeyOf(dataRef.current, navigationKeys)
      }
      return
    }
    if (!enabled) return
    if (untouchedAnswersRef.current !== null) {
      if (untouchedAnswersRef.current === answersKeyOf(dataRef.current, navigationKeys)) return
      untouchedAnswersRef.current = null
    }
    if (key === expectedKey()) {
      dropPending()
      return
    }

    pendingRef.current = { data: dataRef.current, key }
    if (pausedRef.current) return
    const now = Date.now()
    pendingSinceRef.current ??= now
    const remaining = maxWaitMs - (now - pendingSinceRef.current)
    clearTimer()
    timerRef.current = setTimeout(flush, Math.max(0, Math.min(debounceMs, remaining)))
  }, [key, hydrated, enabled, debounceMs, maxWaitMs, dropPending, clearTimer, flush, expectedKey])

  // Onglet masqué, fermé ou rechargé : le démontage React n'a pas lieu, on envoie ici.
  // Tant qu'un brouillon n'est pas confirmé, la fermeture demande confirmation.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (pausedRef.current) return
      const unsaved = pendingRef.current !== null || inFlightKeyRef.current !== null
      if (!unsaved) return
      flush()
      event.preventDefault()
    }
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [flush])

  // Démontage (navigation, retour) : le brouillon en attente part tout de suite.
  useEffect(() => flush, [flush])

  return { hydrated, flush, pause, resume, submit }
}
