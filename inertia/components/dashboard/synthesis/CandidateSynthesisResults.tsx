import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { formatDate, formatDurationSeconds } from '#shared/helpers/date'
import { getExerciseTitle } from '#shared/helpers/exercises'
import type { CandidateSynthesisResult } from '#shared/types/employee_synthesis/candidate_view'
import type { RankedItem } from '#shared/types/exercise/ranking'
import ExerciseResultVisualization from '~/components/exercises/ExerciseResultVisualization'
import { MotivationRankingColumn } from '~/components/exercises/motivation/MotivationRankingColumn'
import Card from '~/components/ui/Card'
import MarkdownContent from '~/components/ui/MarkdownContent'
import type { ExerciseResult } from '~/types'

/** Motivations : les extrêmes seulement, comme dans le PDF ; les autres : graphique existant. */
function SynthesisChart({ result }: { result: CandidateSynthesisResult }) {
  if (result.type === EXERCICE_RESULTS_TYPES.MOTIVATION) {
    const { top = [], bottom = [] } = result.data as { top?: RankedItem[]; bottom?: RankedItem[] }
    return (
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <MotivationRankingColumn title="Ce qui vous motive le plus" items={top} tone="lake" />
        <MotivationRankingColumn
          title="Ce qui vous motive le moins"
          items={bottom}
          tone="apricot"
        />
      </div>
    )
  }
  return <ExerciseResultVisualization result={result as unknown as ExerciseResult} />
}

/** Dernier résultat terminé de chaque exercice, avec son analyse (#236). */
export function CandidateSynthesisResults({ results }: { results: CandidateSynthesisResult[] }) {
  if (results.length === 0) return null
  return (
    <section aria-labelledby="synthesis-results" className="space-y-6">
      <h2 id="synthesis-results" className="text-title-lg text-ink">
        Résultats des exercices
      </h2>
      {results.map((result) => {
        const meta = [
          formatDate(result.date, { day: 'numeric', month: 'long', year: 'numeric' }),
          result.duration > 0 ? formatDurationSeconds(result.duration) : null,
        ].filter(Boolean)
        return (
          <Card key={result.id} className="min-w-0 space-y-6">
            <div className="space-y-1">
              <h3 className="text-title-md text-ink">{getExerciseTitle(result.type)}</h3>
              <p className="text-sm text-muted">{meta.join(' · ')}</p>
            </div>
            <SynthesisChart result={result} />
            {result.qualitativeAnalysis && (
              <div className="space-y-3 border-t border-hairline pt-6">
                <h4 className="text-title-sm text-ink">Conclusions et analyse</h4>
                <MarkdownContent>{result.qualitativeAnalysis}</MarkdownContent>
              </div>
            )}
          </Card>
        )
      })}
    </section>
  )
}
