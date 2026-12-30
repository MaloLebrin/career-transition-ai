import { Head } from '@inertiajs/react'
import { Sparkles } from 'lucide-react'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { formatDate, formatDurationSeconds } from '#shared/helpers/date'
import type { ExerciseAnalysisView } from '#shared/types/exercise/analysis'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { ResultsLockedCard } from '~/components/dashboard/b2c/ResultsLockedCard'
import { QualitativeAnalysisStatusNotice } from '~/components/dashboard/exercises/QualitativeAnalysisStatusNotice'
import ExerciseResultVisualization from '~/components/exercises/ExerciseResultVisualization'
import { TargetActionPlan } from '~/components/exercises/targeting/TargetActionPlan'
import AppLink from '~/components/ui/AppLink'
import { buttonClassName } from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import MarkdownContent from '~/components/ui/MarkdownContent'
import type { ExerciseResult } from '~/types'

interface CandidateExerciseResultProps {
  /** `type` en slug. Réservé au forfait : `locked`, sans réponses ni analyse (#101). */
  result: ExerciseResult
  exerciseTitle: string
  /** État de l'analyse IA quand elle n'est pas affichée (#225). */
  analysis: ExerciseAnalysisView | null
}

/** Résultat d'un exercice terminé, côté candidat (#236). */
export default function CandidateExerciseResult({
  result,
  exerciseTitle,
  analysis,
}: CandidateExerciseResultProps) {
  const exercisePath = `/dashboard/candidat/exercises/${result.type}`
  const targeting = result.type === EXERCICE_RESULTS_TYPES.TARGETING
  const meta = [
    `Terminé le ${formatDate(result.date, { day: 'numeric', month: 'long', year: 'numeric' })}`,
    result.duration > 0 ? formatDurationSeconds(result.duration) : null,
  ].filter(Boolean)

  return (
    <DashboardLayout hideSidebar>
      <Head title={`Résultat : ${exerciseTitle}`} />
      <div className="mx-auto w-full max-w-6xl animate-fade-in space-y-8">
        <AppLink
          href="/dashboard/candidat/exercises"
          className="inline-block text-sm font-medium text-accent hover:underline"
        >
          ← Tous les exercices
        </AppLink>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <h1 className="font-display text-display-sm text-ink">{exerciseTitle}</h1>
            <p className="text-sm text-muted">{meta.join(' · ')}</p>
          </div>
          {!result.locked && (
            <AppLink
              href={exercisePath}
              className={buttonClassName({ variant: 'outline', size: 'md' })}
            >
              Refaire l’exercice
            </AppLink>
          )}
        </div>

        {result.locked ? (
          <ResultsLockedCard
            title="Ce résultat est réservé au forfait"
            description="Vos réponses sont conservées. Le forfait débloque ce résultat et son analyse IA."
          />
        ) : (
          <>
            <section aria-label="Votre résultat" className="min-w-0">
              <ExerciseResultVisualization
                result={result}
                renderTargetActions={
                  targeting ? (target) => <TargetActionPlan target={target} /> : undefined
                }
              />
            </section>

            {result.qualitativeAnalysis && (
              <Card className="space-y-4" role="region" aria-label="Analyse IA">
                <h2 className="flex items-center gap-2 text-title-lg text-ink">
                  <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
                  Analyse IA
                </h2>
                <MarkdownContent>{result.qualitativeAnalysis}</MarkdownContent>
              </Card>
            )}
            {result.analysisLocked && (
              <ResultsLockedCard
                compact
                title="L’analyse IA est incluse dans le forfait"
                description="Votre résultat reste visible. Le forfait ajoute l’analyse IA de chaque exercice."
              />
            )}
            <QualitativeAnalysisStatusNotice
              analysis={analysis}
              retryUrl={`${exercisePath}/analysis/retry`}
              only={['result', 'analysis']}
              exhaustedHint="Terminez de nouveau l’exercice pour demander une nouvelle analyse."
            />
          </>
        )}
      </div>
    </DashboardLayout>
  )
}
