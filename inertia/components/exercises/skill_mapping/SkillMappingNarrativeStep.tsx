import React, { useId } from 'react'
import type { Experience } from '../../../types'
import Badge from '../../ui/Badge'
import Button from '../../ui/Button'
import Card from '../../ui/Card'

interface SkillMappingNarrativeStepProps {
  experiences: Experience[]
  selectedExpId: string
  onSelectExperience: (id: string) => void
  narrative: string
  onNarrativeChange: (narrative: string) => void
  isProcessing: boolean
  onProcess: () => void
  /** Échec de l'assistance IA. */
  error: string | null
  /** Ouvre le tableau sans passer par l'IA ; absente tant que ce n'est pas utile. */
  onOpenTable?: () => void
  tableLabel: string
}

/** Étape 1 de la cartographie : expérience concernée et récit à structurer. */
export const SkillMappingNarrativeStep: React.FC<SkillMappingNarrativeStepProps> = ({
  experiences,
  selectedExpId,
  onSelectExperience,
  narrative,
  onNarrativeChange,
  isProcessing,
  onProcess,
  error,
  onOpenTable,
  tableLabel,
}) => {
  const narrativeTitleId = useId()

  return (
    <div className="max-w-4xl mx-auto space-y-12 animate-fadeIn py-10">
      <div className="text-center space-y-4">
        <Badge variant="violet">Analyse d'Expérience</Badge>
        <h2 className="text-5xl font-black text-slate-900 tracking-tight italic">
          Racontez votre parcours
        </h2>
        <p className="text-slate-500 text-lg font-medium max-w-2xl mx-auto">
          Décrivez vos missions de manière libre. L'IA va simplement structurer vos propos pour en
          extraire une cartographie professionnelle.
        </p>
      </div>

      <div className="space-y-8">
        <Card className="p-8">
          <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-6 px-2">
            1. Sélectionnez l'expérience concernée (Optionnel)
          </h3>
          <div className="flex flex-wrap gap-3">
            {experiences.map((exp) => (
              <button
                key={exp.id}
                onClick={() => onSelectExperience(exp.id === selectedExpId ? '' : exp.id)}
                className={`px-6 py-3 rounded-2xl border-2 transition-all text-xs font-bold cursor-pointer disabled:cursor-not-allowed ${selectedExpId === exp.id ? 'border-violet-600 bg-violet-50 text-violet-700' : 'border-slate-50 bg-slate-50 text-slate-500 hover:border-slate-200'}`}
              >
                {exp.title} @ {exp.company}
              </button>
            ))}
          </div>
        </Card>

        <Card variant="dark" className="p-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id={narrativeTitleId} className="flex items-center text-xl font-bold text-on-ink">
              <span
                className="mr-3 flex h-8 w-8 items-center justify-center rounded-lg bg-surface text-sm"
                aria-hidden="true"
              >
                ✍️
              </span>
              Votre récit
            </h3>
            <span className="text-caption text-on-ink-muted">L'IA va structurer ce texte</span>
          </div>
          <textarea
            aria-labelledby={narrativeTitleId}
            className="min-h-[300px] w-full grow resize-none rounded-2xl border border-on-ink-muted bg-ink p-6 text-lg font-medium text-on-ink outline-none transition-all placeholder:text-on-ink-muted focus:ring-2 focus:ring-accent-on-ink"
            placeholder="Ex: Dans mon dernier poste, j'étais responsable de... J'ai notamment géré le projet X avec l'outil Y, ce qui a permis de réduire les coûts de 15%..."
            value={narrative}
            onChange={(e) => onNarrativeChange(e.target.value)}
          />
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft p-4 text-sm font-bold text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-4 sm:flex-row sm:justify-end">
            {onOpenTable && (
              <Button variant="secondary" size="lg" onClick={onOpenTable}>
                {tableLabel}
              </Button>
            )}
            <Button
              size="lg"
              className="bg-violet-600 border-none sm:px-12"
              disabled={!narrative.trim() || narrative.length < 20}
              isLoading={isProcessing}
              onClick={onProcess}
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M13 10V3L4 14h7v7l9-11h-7z"
                  />
                </svg>
              }
            >
              Restructurer mon récit
            </Button>
          </div>
        </Card>
      </div>
    </div>
  )
}
