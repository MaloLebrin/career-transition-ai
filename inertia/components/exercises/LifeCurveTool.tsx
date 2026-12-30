import type {
  ExerciseToolProps,
  LifeCurveDraft,
  LifeCurvePoint,
  LifeCurveReflection,
  LifeCurveResult,
} from '#shared/types/exercise/tool'
import React, { useState } from 'react'
import { useExerciseDraft } from '../../hooks/use_exercise_draft'
import { useExerciseTimer } from '../../hooks/use_exercise_timer'
import Button from '../ui/Button'
import Card from '../ui/Card'
import { LifeCurveChart } from './life_curve/LifeCurveChart'
import { LifeCurvePointForm } from './life_curve/LifeCurvePointForm'
import { LifeCurveReflectionStep } from './life_curve/LifeCurveReflectionStep'
import { restoreEmptyTexts } from '#shared/helpers/exercise/saved_texts'

type Point = LifeCurvePoint
type Reflection = LifeCurveReflection

type Props = ExerciseToolProps<LifeCurveResult, LifeCurveDraft>

/** Nombre de points pour passer à l'analyse de la courbe. */
const MIN_POINTS = 2

const EMPTY_REFLECTION: Reflection = {
  form: '',
  mostlySatisfied: '',
  amplitude: '',
  explanation: '',
  surprise: '',
  coherence: '',
}

const LifeCurveTool: React.FC<Props> = ({ onSave, onSaveDraft, initialDraftPromise }) => {
  const [step, setStep] = useState<1 | 2>(1)
  const [points, setPoints] = useState<Point[]>([])
  const [newPoint, setNewPoint] = useState<Point>({
    year: new Date().getFullYear(),
    satisfaction: 5,
    label: '',
  })
  const [reflection, setReflection] = useState<Reflection>(EMPTY_REFLECTION)
  const timer = useExerciseTimer()
  // Les deux étapes sont enregistrées en brouillon (#217).
  const draft = useExerciseDraft<LifeCurveDraft>({ points, reflection, step }, onSaveDraft, {
    initialDraftPromise,
    navigationKeys: ['step'],
    onHydrate: (data) => {
      if (!data) return
      const savedPoints = Array.isArray(data.points) ? data.points : []
      setPoints(savedPoints)
      setReflection({ ...EMPTY_REFLECTION, ...restoreEmptyTexts(data.reflection) })
      // Sans courbe, l'étape 2 validerait un résultat vide.
      setStep(data.step === 2 && savedPoints.length >= MIN_POINTS ? 2 : 1)
    },
  })

  const handleAddPoint = () => {
    if (!newPoint.label) return
    const updated = [...points, newPoint].sort((a, b) => a.year - b.year)
    setPoints(updated)
    setNewPoint({ year: newPoint.year + 1, satisfaction: 5, label: '' })
  }

  const removePoint = (idx: number) => {
    setPoints(points.filter((_, i) => i !== idx))
  }

  const sortedData = [...points].sort((a, b) => a.year - b.year)

  const handleSave = () => {
    void draft.submit(() => onSave({ points: sortedData, reflection }, timer.elapsedSeconds()))
  }

  return (
    <Card className="p-10 w-full animate-fadeIn">
      {step === 1 ? (
        <div className="space-y-8">
          <div className="text-center max-w-2xl mx-auto mb-8">
            <h3 className="text-3xl font-black text-slate-900 mb-4 tracking-tight">
              La courbe de vie
            </h3>
            <p className="text-slate-500 leading-relaxed">
              Tracez l'évolution de votre satisfaction professionnelle. Identifiez les sommets de
              réussite et les creux de remise en question.
              <span className="block mt-2 text-[10px] uppercase font-black text-slate-400">
                Suivi du temps actif
              </span>
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <LifeCurvePointForm
              newPoint={newPoint}
              onChange={setNewPoint}
              onAdd={handleAddPoint}
              points={points}
              onRemove={removePoint}
            />

            <div className="lg:col-span-2 space-y-6">
              <LifeCurveChart points={sortedData} />

              {points.length >= MIN_POINTS && (
                <Button onClick={() => setStep(2)} className="w-full" variant="primary" size="lg">
                  Suivant : Analyse de votre courbe
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <LifeCurveReflectionStep
          reflection={reflection}
          onChange={setReflection}
          onBack={() => setStep(1)}
          onSubmit={handleSave}
        />
      )}
    </Card>
  )
}

export default LifeCurveTool
