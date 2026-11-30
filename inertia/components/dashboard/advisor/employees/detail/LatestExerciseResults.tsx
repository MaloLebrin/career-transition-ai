import { formatInAppTimeZone } from '#shared/helpers/date'
import { latestResultPerType } from '#shared/helpers/support_plan'
import AppLink from '~/components/ui/AppLink'
import { EXERCISE_COLORS, EXERCISE_LIST, EXERCISE_SLUGS } from '~/config/exercises'
import type { ExerciseResult, ExerciseType } from '~/types'

interface LatestExerciseResultsProps {
  employeeId: string
  results: ExerciseResult[]
}

/** Dernier résultat de chaque exercice réalisé, avec lien vers son détail. */
export function LatestExerciseResults({ employeeId, results }: LatestExerciseResultsProps) {
  return (
    <div className="mt-8 pt-8 border-t border-brand-navy/5">
      <h3 className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest mb-4">
        Résultats des exercices
      </h3>
      {results.length === 0 ? (
        <p className="text-brand-navy/60 text-sm">Aucun exercice réalisé pour l&apos;instant.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {latestResultPerType(results).map((res) => {
            const slug =
              EXERCISE_SLUGS[res.type as keyof typeof EXERCISE_SLUGS] ??
              (res.type as string).toLowerCase()
            const title = EXERCISE_LIST.find((e) => e.slug === slug)?.title ?? (res.type as string)
            const dateStr = res.date
              ? formatInAppTimeZone(res.date, { day: 'numeric', month: 'short', year: 'numeric' })
              : '—'
            const colors = EXERCISE_COLORS[res.type as ExerciseType]
            return (
              <AppLink
                key={res.id}
                href={`/dashboard/conseiller/employees/${employeeId}/exercises/results/${slug}`}
                className={`block p-4 rounded-2xl border hover:shadow-md transition-all ${colors ? `${colors.bg} ${colors.border}` : 'bg-brand-ivory/30 border-brand-navy/5 hover:bg-white hover:border-brand-sage/30'}`}
              >
                <h4 className={`font-bold ${colors ? colors.text : 'text-brand-navy'}`}>{title}</h4>
                <p className="text-brand-navy/50 text-xs mt-1">Complété le {dateStr}</p>
              </AppLink>
            )
          })}
        </div>
      )}
    </div>
  )
}
