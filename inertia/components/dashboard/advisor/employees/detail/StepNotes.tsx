import { getExerciseTitle } from '#shared/helpers/exercises'
import { useMemo } from 'react'
import NotesSection from '~/components/dashboard/NotesSection'
import type { ExerciseResult } from '~/types'
import type { Note } from '~/types/note'

interface StepNotesProps {
  employeeId: number
  stepId: number
  results: ExerciseResult[]
  notes: Note[]
}

/**
 * Notes de l'équipe dans la vue d'étape (#219) : une section par résultat
 * d'exercice, puis celles du RDV. Une note d'exercice se rattache à un résultat :
 * tant que l'exercice n'est pas commencé, on note au niveau du RDV.
 */
export function StepNotes({ employeeId, stepId, results, notes }: StepNotesProps) {
  // Mémoïsé : `NotesSection` recharge sa liste dès que `initialNotes` change d'identité.
  const { byResult, ofStep } = useMemo(
    () => ({
      byResult: results.map((result) => ({
        result,
        notes: notes.filter((note) => note.exerciseResultId === result.id),
      })),
      ofStep: notes.filter((note) => !results.some(({ id }) => id === note.exerciseResultId)),
    }),
    [results, notes]
  )

  return (
    <>
      {byResult.map(({ result, notes: resultNotes }) => (
        <NotesSection
          key={result.id}
          employeeId={employeeId}
          context="exercise"
          exerciseResultId={result.id}
          title={`Notes : ${getExerciseTitle(result.type)}`}
          isAdvisor
          initialNotes={resultNotes}
        />
      ))}
      <NotesSection
        employeeId={employeeId}
        context="step"
        supportPlanStepId={stepId}
        title="Notes du RDV"
        isAdvisor
        initialNotes={ofStep}
      />
    </>
  )
}
