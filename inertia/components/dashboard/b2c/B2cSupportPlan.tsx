import { CalendarClock, MapPin } from 'lucide-react'
import { BILLING_PATHS } from '#shared/constants/billing'
import { getExerciseTitle } from '#shared/helpers/exercises'
import { requiresPaidPlan } from '#shared/helpers/support_plan'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import { ExerciseResultLink } from '~/components/dashboard/exercises/ExerciseResultLink'
import { AppointmentCalendarLink } from '~/components/dashboard/steps/AppointmentCalendarLink'
import { AppointmentDate } from '~/components/dashboard/steps/AppointmentDate'
import AppLink from '~/components/ui/AppLink'
import Badge from '~/components/ui/Badge'
import { buttonClassName } from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import LinkActions from '~/components/ui/LinkActions'
import type { EmployeeData } from '~/types/employee'

type PlanStep = EmployeeData['plan'][number]

interface B2cSupportPlanProps {
  plan: PlanStep[]
  exerciseAccess: ExerciseAccess
  /** Slugs des exercices terminés. */
  completedSlugs: string[]
}

function stepStatus(step: PlanStep) {
  if (step.completed) return <Badge variant="success">Validée</Badge>
  if (step.isLocked) return <Badge variant="warning">Pas encore ouverte</Badge>
  return <Badge>À faire</Badge>
}

/** Exercices proposés : lien si le forfait les ouvre, sinon annoncés comme inclus dedans. */
function ProposedExercises({
  step,
  exerciseAccess,
  completedSlugs,
}: Omit<B2cSupportPlanProps, 'plan'> & { step: PlanStep }) {
  const proposed = step.associatedExercises ?? []
  if (proposed.length === 0) return null
  const paid = proposed.filter((type) => requiresPaidPlan(exerciseAccess, type))

  return (
    <div className="space-y-3">
      <p className="text-caption text-muted">
        Exercice{proposed.length > 1 ? 's' : ''} proposé{proposed.length > 1 ? 's' : ''}
      </p>
      <ul className="space-y-2">
        {proposed.map((type) => {
          const slug = type.toLowerCase()
          const title = getExerciseTitle(type)
          return (
            <li key={type} className="flex flex-wrap items-center gap-2 text-sm">
              {paid.includes(type) ? (
                <>
                  <span className="text-ink-soft">{title}</span>
                  <Badge variant="lavender">Inclus dans le forfait</Badge>
                </>
              ) : (
                <>
                  <AppLink
                    href={`/dashboard/candidat/exercises/${slug}`}
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    {title}
                  </AppLink>
                  {completedSlugs.includes(slug) && (
                    <>
                      <Badge variant="success">Terminé</Badge>
                      <ExerciseResultLink type={slug} title={title} />
                    </>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
      {paid.length > 0 && exerciseAccess.paymentsEnabled && (
        <AppLink
          href={BILLING_PATHS.offer}
          className="inline-block text-sm font-semibold text-accent underline-offset-4 hover:underline"
        >
          Voir le forfait
        </AppLink>
      )}
    </div>
  )
}

/**
 * Feuille de route proposée par l'expert à un particulier (#218), rien sans
 * étape. Elle propose sans rien ouvrir ni fermer : les exercices suivent le
 * forfait, que l'étape soit ouverte ou non, et le catalogue reste complet.
 */
export function B2cSupportPlan({ plan, exerciseAccess, completedSlugs }: B2cSupportPlanProps) {
  if (plan.length === 0) return null

  return (
    <Card className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-title-lg text-ink">Votre feuille de route</h2>
        <p className="text-sm text-muted">Les étapes et rendez-vous proposés par votre expert.</p>
      </div>
      <ol className="space-y-4" aria-label="Étapes de votre feuille de route">
        {plan.map((step, index) => {
          const name = `RDV ${(step.sortOrder ?? index) + 1}`
          return (
            <li key={step.id}>
              <Card variant="flat" padding="md" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-title-md text-ink">
                    {step.title ? `${name} : ${step.title}` : name}
                  </h3>
                  {stepStatus(step)}
                </div>
                {(step.scheduledAt || step.locationOrLink) && (
                  <div className="space-y-2 text-sm text-ink-soft">
                    {step.scheduledAt && (
                      <p className="flex items-center gap-2">
                        <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <AppointmentDate scheduledAt={step.scheduledAt} status={step.status} />
                      </p>
                    )}
                    {step.locationOrLink && (
                      <div className="flex flex-wrap items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">{step.locationOrLink}</span>
                        <LinkActions value={step.locationOrLink} />
                      </div>
                    )}
                  </div>
                )}
                {step.instructions && <p className="text-sm text-ink-soft">{step.instructions}</p>}
                <ProposedExercises
                  step={step}
                  exerciseAccess={exerciseAccess}
                  completedSlugs={completedSlugs}
                />
                {step.isLocked ? (
                  <p className="text-sm text-muted">
                    Votre expert ouvrira le détail de cette étape. Vos exercices ne changent pas.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-4">
                    <AppLink
                      href={`/dashboard/candidat/steps/${step.id}`}
                      className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      aria-label={`Voir le ${name}`}
                    >
                      Voir l’étape
                    </AppLink>
                    <AppointmentCalendarLink
                      stepHref={`/dashboard/candidat/steps/${step.id}`}
                      name={name}
                      scheduledAt={step.scheduledAt}
                      status={step.status}
                    />
                  </div>
                )}
              </Card>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
