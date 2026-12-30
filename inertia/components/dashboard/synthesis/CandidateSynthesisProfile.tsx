import { formatDate } from '#shared/helpers/date'
import type {
  CandidateSynthesisEducation,
  CandidateSynthesisEmployee,
} from '#shared/types/employee_synthesis/candidate_view'
import Card from '~/components/ui/Card'

const monthYear = (date: string) => formatDate(date, { month: 'short', year: 'numeric' })

/** « janv. 2020 – mars 2023 », comme dans le PDF. */
function periodText(
  item: Pick<CandidateSynthesisEducation, 'startDate' | 'endDate' | 'isCurrent'>,
  ongoing: string
): string {
  if (item.endDate) return `${monthYear(item.startDate)} – ${monthYear(item.endDate)}`
  return item.isCurrent ? `${monthYear(item.startDate)} – ${ongoing}` : monthYear(item.startDate)
}

interface PathItem {
  id: number
  title: string
  meta: string
  description: string | null
}

function PathCard({ title, items }: { title: string; items: PathItem[] }) {
  if (items.length === 0) return null
  return (
    <Card className="space-y-6">
      <h2 className="text-title-lg text-ink">{title}</h2>
      <ul className="space-y-6">
        {items.map((item) => (
          <li key={item.id} className="min-w-0 space-y-1 break-words">
            <h3 className="text-title-sm text-ink">{item.title}</h3>
            <p className="text-sm text-muted">{item.meta}</p>
            {item.description && (
              <p className="whitespace-pre-wrap text-sm text-ink-soft">{item.description}</p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Profil, parcours et compétences de la synthèse : les rubriques du PDF (#236). */
export function CandidateSynthesisProfile({ employee }: { employee: CandidateSynthesisEmployee }) {
  return (
    <>
      <Card className="space-y-4">
        <h2 className="text-title-lg text-ink">Profil</h2>
        <p className="break-words text-sm text-ink-soft">{employee.email}</p>
        {employee.summary && (
          <p className="whitespace-pre-wrap break-words text-sm text-ink-soft">
            {employee.summary}
          </p>
        )}
      </Card>

      <PathCard
        title="Expériences professionnelles"
        items={employee.experiences.map((experience) => ({
          id: experience.id,
          title: experience.title,
          meta: [experience.company, experience.type, periodText(experience, 'à ce jour')]
            .filter(Boolean)
            .join(' · '),
          description: experience.description,
        }))}
      />
      <PathCard
        title="Formations"
        items={employee.educations.map((education) => ({
          id: education.id,
          title: education.degree,
          meta: [education.school, periodText(education, 'en cours')].filter(Boolean).join(' · '),
          description: education.description,
        }))}
      />

      {employee.skills.length > 0 && (
        <Card className="space-y-4">
          <h2 className="text-title-lg text-ink">Compétences</h2>
          <ul className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
            {employee.skills.map((skill) => (
              <li key={skill.name} className="space-y-1.5">
                <div className="flex justify-between gap-3 text-sm text-ink-soft">
                  <span className="min-w-0 break-words">{skill.name}</span>
                  <span className="shrink-0 text-muted">{skill.level}/5</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-soft">
                  <div
                    className="h-full rounded-full bg-tint-lake-bold"
                    style={{ width: `${(skill.level / 5) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}
