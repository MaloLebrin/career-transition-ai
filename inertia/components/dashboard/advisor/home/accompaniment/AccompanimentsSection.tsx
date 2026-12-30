import { AccompanimentCard } from '~/components/dashboard/advisor/home/accompaniment/AccompanimentCard'
import Card from '~/components/ui/Card'
import AppLink from '~/components/ui/AppLink'
import { ADVISOR_UNARCHIVED_EMPLOYEES_PATH } from '#shared/constants/advisor_home'
import { AccompanimentProgress } from '~/types/employee'

export function AccompanimentsSection({
  accompaniments,
  total = accompaniments.length,
}: {
  accompaniments: AccompanimentProgress[]
  /** Fiches suivies non archivées, au total : l'accueil n'en détaille qu'une partie (#176). */
  total?: number
}) {
  return (
    <Card className="p-8">
      <h3 className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest mb-6 pb-3 border-b border-brand-sage/20">
        Vue des accompagnements
      </h3>
      {accompaniments.length === 0 ? (
        <p className="text-center py-8 text-brand-navy/40 text-xs font-medium italic">
          Aucun candidat suivi
        </p>
      ) : (
        <div className="space-y-3">
          {accompaniments.map((acc) => (
            <AccompanimentCard key={acc.employeeId} acc={acc} />
          ))}
        </div>
      )}
      {total > accompaniments.length && (
        <AppLink
          href={ADVISOR_UNARCHIVED_EMPLOYEES_PATH}
          className="mt-6 inline-flex text-sm font-semibold text-accent hover:underline"
        >
          Voir les {total} candidats
        </AppLink>
      )}
    </Card>
  )
}
