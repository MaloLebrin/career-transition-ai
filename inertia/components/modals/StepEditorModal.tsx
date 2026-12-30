import { requiresPaidPlan } from '#shared/helpers/support_plan'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import { useForm } from '@inertiajs/react'
import React, { useEffect, useId, useMemo } from 'react'
import { EXERCISE_LIST } from '~/config/exercises'
import { useRefusal } from '~/hooks/use_refusal'
import { ExerciseType, SupportPlanStep } from '~/types'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import DateTimePicker from '../ui/DateTimePicker'
import Input from '../ui/Input'
import { Modal } from '../ui/Modal'
import { RefusalAlert } from '../ui/RefusalAlert'

interface Props {
  employeeId: number | string
  step?: SupportPlanStep
  stepNumber?: number
  completedExercises?: ExerciseType[]
  /** Accès d'un particulier aux exercices, `null` pour un candidat de cabinet (#218). */
  exerciseAccess?: ExerciseAccess | null
  onClose: () => void
}

export const StepEditorModal: React.FC<Props> = ({
  employeeId,
  step,
  stepNumber,
  completedExercises = [],
  exerciseAccess = null,
  onClose,
}) => {
  const isEditing = !!step
  const instructionsId = useId()
  const exercisesLabelId = useId()
  const { data, setData, post, put, processing, errors, reset } = useForm({
    instructions: step?.instructions ?? '',
    scheduledAt: step?.scheduledAt ?? '',
    locationOrLink: step?.locationOrLink ?? '',
    associatedExercises: (step?.associatedExercises ?? []).map((e) => e.toLowerCase()),
    isLocked: step?.isLocked ?? true,
  })
  const { refusal, whenAccepted } = useRefusal()

  useEffect(() => {
    if (step) {
      setData({
        instructions: step.instructions ?? '',
        scheduledAt: step.scheduledAt ?? '',
        locationOrLink: step.locationOrLink ?? '',
        associatedExercises: (step.associatedExercises ?? []).map((e) => e.toLowerCase()),
        isLocked: step.isLocked ?? true,
      })
    }
  }, [step])

  const handleExerciseToggle = (slug: string) => {
    const current = data.associatedExercises
    if (current.includes(slug)) {
      setData(
        'associatedExercises',
        current.filter((e) => e !== slug)
      )
    } else {
      setData('associatedExercises', [...current, slug])
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    const payload = {
      ...data,
      associatedExercises: data.associatedExercises.length > 0 ? data.associatedExercises : [],
      scheduledAt: data.scheduledAt || null,
      locationOrLink: data.locationOrLink || null,
    }
    const submitOptions = {
      data: payload,
      ...whenAccepted(() => {
        reset()
        onClose()
      }),
    } as any

    if (isEditing && step) {
      put(`/dashboard/conseiller/employees/${employeeId}/steps/${step.id}`, submitOptions)
    } else {
      post(`/dashboard/conseiller/employees/${employeeId}/steps`, submitOptions)
    }
  }

  const displayNumber = useMemo(() => {
    return isEditing && step?.sortOrder !== undefined ? step.sortOrder + 1 : (stepNumber ?? '?')
  }, [isEditing, step, stepNumber])

  const availableExercises = useMemo(() => {
    return EXERCISE_LIST.filter(
      (exercise) => !completedExercises.includes(exercise.slug as ExerciseType)
    )
  }, [completedExercises])

  return (
    <Modal
      open
      onClose={onClose}
      title={isEditing ? `Modifier RDV ${displayNumber}` : `Nouveau RDV ${displayNumber}`}
      description={
        isEditing
          ? 'Modifiez les informations de ce rendez-vous.'
          : 'Planifiez un nouveau rendez-vous pour la feuille de route.'
      }
      dismissible={!processing}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <DateTimePicker
          label="Date et heure du RDV"
          value={data.scheduledAt}
          onChange={(next) => setData('scheduledAt', next)}
          error={errors.scheduledAt}
          hint="Choisissez la date puis l'heure du RDV."
          required
          minuteStep={15}
        />

        <Input
          label="Lieu ou lien visio"
          placeholder="Ex: Salle 3 ou https://meet.google.com/..."
          value={data.locationOrLink}
          onChange={(e) => setData('locationOrLink', e.target.value)}
          error={errors.locationOrLink}
        />

        <div>
          <label htmlFor={instructionsId} className="block text-sm font-medium text-ink-soft mb-2">
            Consigne pour l'accompagné
          </label>
          <textarea
            id={instructionsId}
            className="w-full border border-hairline-strong rounded-2xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-accent transition-all resize-none min-h-[100px]"
            placeholder="Instructions à destination du candidat avant ce RDV..."
            value={data.instructions}
            onChange={(e) => setData('instructions', e.target.value)}
          />
          {errors.instructions && <p className="text-danger text-xs mt-1">{errors.instructions}</p>}
        </div>

        <div>
          <p id={exercisesLabelId} className="block text-sm font-medium text-ink-soft mb-3">
            Exercices associés
          </p>
          <div
            role="group"
            aria-labelledby={exercisesLabelId}
            className="grid grid-cols-1 gap-2 max-h-[200px] overflow-y-auto pr-2"
          >
            {availableExercises.map((exercise) => (
              <label
                key={exercise.slug}
                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  data.associatedExercises.includes(exercise.slug)
                    ? 'border-accent bg-accent-soft'
                    : 'border-hairline-strong hover:border-muted-soft'
                }`}
              >
                <input
                  type="checkbox"
                  checked={data.associatedExercises.includes(exercise.slug)}
                  onChange={() => handleExerciseToggle(exercise.slug)}
                  className="w-4 h-4 rounded border-hairline-strong text-accent focus:ring-accent"
                />
                <span className="text-sm font-medium text-ink-soft">{exercise.title}</span>
                {requiresPaidPlan(exerciseAccess, exercise.slug) && (
                  <Badge variant="lavender" className="ml-auto">
                    Forfait requis
                  </Badge>
                )}
              </label>
            ))}
          </div>
          {exerciseAccess && (
            <p className="mt-2 text-sm text-muted">
              Proposer un exercice ne l’ouvre pas : l’accès dépend du forfait du candidat.
            </p>
          )}
          {data.associatedExercises.length > 0 && (
            <p className="text-xs text-accent mt-2">
              {data.associatedExercises.length} exercice
              {data.associatedExercises.length > 1 ? 's' : ''} sélectionné
              {data.associatedExercises.length > 1 ? 's' : ''}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="isLocked"
            checked={data.isLocked}
            onChange={(e) => setData('isLocked', e.target.checked)}
            className="w-5 h-5 rounded border-hairline-strong text-accent focus:ring-accent"
          />
          <label htmlFor="isLocked" className="text-sm font-medium text-ink-soft">
            {exerciseAccess
              ? 'RDV verrouillé (le candidat voit le RDV sans pouvoir l’ouvrir)'
              : "RDV verrouillé (l'accompagné ne peut pas accéder aux exercices)"}
          </label>
        </div>

        <RefusalAlert message={refusal} />

        <div className="flex gap-3 pt-4">
          <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" className="flex-1" disabled={processing}>
            {processing ? 'Enregistrement...' : isEditing ? 'Mettre à jour' : 'Créer'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export default StepEditorModal
