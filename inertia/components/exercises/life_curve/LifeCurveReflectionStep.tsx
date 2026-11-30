import type { LifeCurveReflection } from '#shared/types/exercise/tool'
import React from 'react'
import Button from '../../ui/Button'
import { LifeCurveReflectionQuestion } from './LifeCurveReflectionQuestion'

const QUESTIONS: { key: keyof LifeCurveReflection; label: string }[] = [
  { key: 'form', label: 'Quelle est la forme de votre courbe de vie ?' },
  { key: 'mostlySatisfied', label: "Est-elle plus souvent satisfaisante qu'insatisfaisante ?" },
  { key: 'amplitude', label: 'A-t-elle une grande amplitude ?' },
  { key: 'explanation', label: 'Pouvez-vous expliquer ce relief ?' },
  { key: 'surprise', label: 'Êtes-vous surpris par cette courbe ?' },
  { key: 'coherence', label: 'Est-elle cohérente avec votre parcours ?' },
]

interface LifeCurveReflectionStepProps {
  reflection: LifeCurveReflection
  onChange: (reflection: LifeCurveReflection) => void
  onBack: () => void
  onSubmit: () => void
}

/** Étape 2 de la courbe de vie : questions d'analyse puis finalisation. */
export const LifeCurveReflectionStep: React.FC<LifeCurveReflectionStepProps> = ({
  reflection,
  onChange,
  onBack,
  onSubmit,
}) => (
  <div className="animate-fadeIn max-w-3xl mx-auto space-y-12">
    <div className="text-center">
      <h3 className="text-3xl font-black text-slate-900 mb-4 tracking-tight">
        Exploitons vos réponses
      </h3>
      <p className="text-slate-500">
        Prenez un moment pour analyser le relief de votre parcours professionnel.
      </p>
    </div>

    <div className="space-y-8">
      {QUESTIONS.map(({ key, label }) => (
        <LifeCurveReflectionQuestion
          key={key}
          label={label}
          value={reflection[key]}
          onChange={(v) => onChange({ ...reflection, [key]: v })}
        />
      ))}
    </div>

    <div className="flex space-x-4 pt-8">
      <Button onClick={onBack} variant="ghost" size="md">
        Retour
      </Button>
      <Button onClick={onSubmit} className="grow" variant="primary" size="lg">
        Finaliser l'analyse
      </Button>
    </div>
  </div>
)
