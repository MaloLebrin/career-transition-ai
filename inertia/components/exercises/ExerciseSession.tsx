import { EXERCISE_DRAFT_ORIGINS, type ExerciseDraftOrigin } from '#shared/constants/exercises'
import type { ExerciseDraftSnapshot, InitialDraftPromise } from '#shared/types/exercise/tool'
import { Fragment, useRef, useState, type ReactNode } from 'react'
import type { SaveExerciseDraftOptions } from '~/hooks/use_exercises'
import Button from '../ui/Button'
import ConfirmModal, { type ConfirmModalState } from '../ui/ConfirmModal'

type ToolProps = {
  onSave: (data: unknown, duration: number) => Promise<boolean>
  onSaveDraft: (data: unknown) => Promise<boolean>
  initialDraftPromise: InitialDraftPromise<any>
  onRestart?: () => void
}

interface ExerciseSessionProps {
  /** Réponses envoyées par le serveur à l'ouverture ; relues une seule fois. */
  initialDraft: ExerciseDraftSnapshot<any> | null
  saveDraft: (data: unknown, options?: SaveExerciseDraftOptions) => Promise<boolean>
  saveResult: (data: unknown, duration: number) => Promise<boolean>
  children: (tool: ToolProps) => ReactNode
}

const RESTART_WARNINGS: Record<ExerciseDraftOrigin, string> = {
  [EXERCISE_DRAFT_ORIGINS.COMPLETED]:
    'Vous repartez d’un exercice vide. Votre résultat terminé et son analyse restent en place jusqu’à ce que vous validiez la nouvelle tentative.',
  [EXERCISE_DRAFT_ORIGINS.ATTEMPT]:
    'Les réponses de la tentative en cours seront effacées. Votre résultat terminé et son analyse restent en place.',
  [EXERCISE_DRAFT_ORIGINS.DRAFT]: 'Les réponses déjà saisies seront effacées.',
}

/**
 * Passage d'un exercice (#217). Rouvrir un exercice terminé montre ses réponses ; les
 * modifier ou « Recommencer » ouvre une nouvelle tentative, enregistrée à part du
 * résultat terminé jusqu'à sa validation. Un enregistrement refusé est toujours affiché.
 */
export function ExerciseSession({
  initialDraft,
  saveDraft,
  saveResult,
  children,
}: ExerciseSessionProps) {
  const [snapshot, setSnapshot] = useState(initialDraft)
  /** Ce que le serveur détient ; `null` : rien d'enregistré. */
  const [origin, setOrigin] = useState<ExerciseDraftOrigin | null>(() =>
    initialDraft ? (initialDraft.origin ?? EXERCISE_DRAFT_ORIGINS.DRAFT) : null
  )
  const [round, setRound] = useState(0)
  const [draftRefused, setDraftRefused] = useState(false)
  const [restartState, setRestartState] = useState<ConfirmModalState | null>(null)

  const originRef = useRef(origin)
  /** Outil dont les brouillons sont acceptés ; `null` pendant une remise à zéro. */
  const activeRoundRef = useRef<number | null>(0)
  const inFlightRef = useRef(new Set<Promise<unknown>>())

  const send = async (data: unknown): Promise<boolean> => {
    const completed = originRef.current === EXERCISE_DRAFT_ORIGINS.COMPLETED
    const saved = completed ? await saveDraft(data, { newAttempt: true }) : await saveDraft(data)
    if (saved) {
      originRef.current =
        completed || originRef.current === EXERCISE_DRAFT_ORIGINS.ATTEMPT
          ? EXERCISE_DRAFT_ORIGINS.ATTEMPT
          : EXERCISE_DRAFT_ORIGINS.DRAFT
      setOrigin(originRef.current)
    }
    setDraftRefused(!saved)
    return saved
  }

  /** Brouillon envoyé tout de suite (fermeture d'onglet comprise), et suivi. */
  const sendDraft = (data: unknown): Promise<boolean> => {
    const sending = send(data)
    inFlightRef.current.add(sending)
    const done = () => inFlightRef.current.delete(sending)
    sending.then(done, done)
    return sending
  }

  /** Un brouillon encore en route n'arrive jamais après une remise à zéro ou le résultat. */
  const draftsSettled = () => Promise.allSettled([...inFlightRef.current])

  const handleRestart = async () => {
    setRestartState('loading')
    activeRoundRef.current = null
    await draftsSettled()
    const accepted = originRef.current === null || (await send({}).catch(() => false))
    if (!accepted) {
      // Rien n'a changé : la saisie à l'écran reste, son enregistrement reprend.
      activeRoundRef.current = round
      setRestartState('error')
      return
    }
    const next = round + 1
    activeRoundRef.current = next
    setSnapshot(originRef.current ? { origin: originRef.current, data: {} } : null)
    setRound(next)
    setDraftRefused(false)
    setRestartState(null)
  }

  const askRestart = () => setRestartState('idle')
  const reopened =
    origin === EXERCISE_DRAFT_ORIGINS.COMPLETED || origin === EXERCISE_DRAFT_ORIGINS.ATTEMPT

  return (
    <>
      {reopened && (
        <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-hairline bg-surface-soft p-6 sm:flex-row sm:items-center sm:justify-between">
          <div role="status" className="space-y-1">
            <p className="text-title-sm text-ink">
              {origin === EXERCISE_DRAFT_ORIGINS.COMPLETED
                ? 'Exercice terminé'
                : 'Nouvelle tentative en cours'}
            </p>
            <p className="text-sm text-ink-soft">
              {origin === EXERCISE_DRAFT_ORIGINS.COMPLETED
                ? 'Voici vos réponses enregistrées. Si vous les modifiez, votre résultat ne change qu’une fois l’exercice validé.'
                : 'Votre résultat terminé reste en place jusqu’à la validation.'}
            </p>
          </div>
          <Button onClick={askRestart} variant="outline" size="sm" className="shrink-0">
            Recommencer
          </Button>
        </div>
      )}

      {draftRefused && (
        <p
          role="alert"
          className="mb-6 rounded-xl bg-danger-soft p-4 text-sm font-bold text-danger"
        >
          Vos dernières réponses ne sont pas enregistrées. Gardez cette page ouverte : un nouvel
          essai aura lieu à votre prochaine modification.
        </p>
      )}

      <Fragment key={round}>
        {children({
          onSave: async (data, duration) => {
            await draftsSettled()
            return saveResult(data, duration)
          },
          onSaveDraft: async (data) => (activeRoundRef.current === round ? sendDraft(data) : false),
          initialDraftPromise: Promise.resolve(snapshot),
          onRestart: reopened ? undefined : askRestart,
        })}
      </Fragment>

      <ConfirmModal
        isOpen={restartState !== null}
        title="Recommencer l’exercice ?"
        description={RESTART_WARNINGS[origin ?? EXERCISE_DRAFT_ORIGINS.DRAFT]}
        variant="warning"
        state={restartState ?? 'idle'}
        errorMessage="L’exercice n’a pas pu être remis à zéro. Vos réponses sont intactes, réessayez dans un instant."
        confirmLabel="Recommencer"
        closeOnBackdrop={restartState !== 'loading'}
        onCancel={() => setRestartState(null)}
        onConfirm={() => void handleRestart()}
      />
    </>
  )
}
