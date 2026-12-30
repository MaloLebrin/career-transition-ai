import type { ExerciseToolProps, PersonalityScores } from '#shared/types/exercise/tool'
import React, { useState } from 'react'
import { useExerciseDraft } from '../../hooks/use_exercise_draft'
import { useExerciseTimer } from '../../hooks/use_exercise_timer'
import Button from '../ui/Button'
import Card from '../ui/Card'

type Props = ExerciseToolProps<PersonalityScores>

const DEFAULT_SCORES: PersonalityScores = {
  openness: 5,
  conscientiousness: 5,
  extraversion: 5,
  agreeableness: 5,
  neuroticism: 5,
}

const MIN_SCORE = 1
const MAX_SCORE = 10

/** Scores enregistrés ; une valeur absente ou hors échelle garde sa position par défaut. */
function savedScores(data: Partial<PersonalityScores>): PersonalityScores {
  const entries = (Object.keys(DEFAULT_SCORES) as (keyof PersonalityScores)[]).map((key) => {
    const value = data[key]
    const valid = typeof value === 'number' && value >= MIN_SCORE && value <= MAX_SCORE
    return [key, valid ? value : DEFAULT_SCORES[key]]
  })
  return Object.fromEntries(entries)
}

const PersonalityTool: React.FC<Props> = ({ onSave, onSaveDraft, initialDraftPromise }) => {
  const [scores, setScores] = useState<PersonalityScores>(DEFAULT_SCORES)
  const timer = useExerciseTimer()
  const draft = useExerciseDraft<PersonalityScores>(scores, onSaveDraft, {
    initialDraftPromise,
    onHydrate: (data) => {
      if (data) setScores(savedScores(data))
    },
  })

  const fields: { key: keyof PersonalityScores; label: string; desc: string }[] = [
    {
      key: 'openness',
      label: "Ouverture d'esprit",
      desc: 'Curiosité intellectuelle et préférence pour la nouveauté.',
    },
    {
      key: 'conscientiousness',
      label: 'Conscience professionnelle',
      desc: 'Auto-discipline, organisation et sens du devoir.',
    },
    {
      key: 'extraversion',
      label: 'Extraversion',
      desc: 'Énergie puisée dans les interactions sociales.',
    },
    {
      key: 'agreeableness',
      label: 'Amabilité',
      desc: 'Tendance à être compatissant et coopératif.',
    },
    {
      key: 'neuroticism',
      label: 'Névrosisme / Stabilité Émotionnelle',
      desc: 'Sensibilité au stress et aux émotions négatives.',
    },
  ]

  const handleSave = () => {
    void draft.submit(() => onSave(scores, timer.elapsedSeconds()))
  }

  return (
    <Card variant="default" className="p-6">
      <h3 className="text-xl font-black mb-6 text-amber-900 uppercase tracking-tight">
        Questionnaire de Personnalité (Big Five)
      </h3>
      <div className="flex justify-between items-center mb-8">
        <p className="text-slate-600">
          Positionnez-vous sur ces 5 traits fondamentaux pour affiner votre profil professionnel.
        </p>
        <span className="text-[10px] font-black uppercase text-slate-400 bg-slate-50 px-2 py-1 rounded">
          Chronométré
        </span>
      </div>

      <div className="space-y-8">
        {fields.map((field) => (
          // Fixed: Cast field.key to String to avoid symbol key issue
          <div key={String(field.key)} className="space-y-3">
            <div className="flex justify-between items-baseline">
              <label className="text-sm font-bold text-slate-700">{field.label}</label>
              <span className="text-amber-600 font-bold bg-amber-50 px-2 rounded">
                {scores[field.key]} / 10
              </span>
            </div>
            <p className="text-xs text-slate-400 italic">{field.desc}</p>
            <input
              type="range"
              min={MIN_SCORE}
              max={MAX_SCORE}
              value={scores[field.key]}
              onChange={(e) =>
                setScores((prev) => ({ ...prev, [field.key]: parseInt(e.target.value) }))
              }
              className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
          </div>
        ))}
      </div>

      <Button onClick={handleSave} className="mt-10 w-full" variant="primary" size="lg">
        Finaliser le profil de personnalité
      </Button>
    </Card>
  )
}

export default PersonalityTool
