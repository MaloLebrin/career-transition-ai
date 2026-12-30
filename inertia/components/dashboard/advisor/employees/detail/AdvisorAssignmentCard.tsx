import { employeeAdvisorPath } from '#shared/constants/employee'
import type { AdvisorAssignment } from '#shared/types/employee/advisor'
import { useForm } from '@inertiajs/react'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import SelectField from '~/components/ui/SelectField'
import { useRefusal } from '~/hooks/use_refusal'

interface AdvisorAssignmentCardProps {
  employeeId: string
  assignment: AdvisorAssignment
}

/** Conseiller de la fiche et réassignation, pour l'admin du cabinet (#230). */
export function AdvisorAssignmentCard({ employeeId, assignment }: AdvisorAssignmentCardProps) {
  const { advisorId, advisor, members } = assignment
  const { data, setData, transform, put, processing } = useForm({ toUserId: '' })
  const { refusal, whenAccepted } = useRefusal()
  const targets = members.filter((member) => member.id !== advisorId)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    transform(({ toUserId }) => ({ toUserId: Number(toUserId) }) as never)
    put(employeeAdvisorPath(employeeId), {
      preserveScroll: true,
      ...whenAccepted(() => setData('toUserId', '')),
    })
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-bold text-ink">Conseiller</h2>
      {advisor?.active ? (
        <p className="text-sm text-ink">{advisor.name}</p>
      ) : (
        <p className="rounded-xl bg-warning-soft p-3 text-sm font-medium text-warning">
          {advisor
            ? `${advisor.name} n’a plus accès à l’application.`
            : 'Aucun conseiller ne suit ce candidat.'}{' '}
          Seuls les administrateurs voient cette fiche.
        </p>
      )}
      {targets.length > 0 && (
        <form onSubmit={submit} className="space-y-3">
          <SelectField
            aria-label="Confier ce candidat à"
            options={[
              { value: '', label: 'Confier ce candidat à…' },
              ...targets.map(({ id, name }) => ({ value: String(id), label: name })),
            ]}
            value={data.toUserId}
            onChange={(toUserId) => setData('toUserId', toUserId)}
          />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={data.toUserId === '' || processing}
          >
            Confier
          </Button>
        </form>
      )}
      <RefusalAlert message={refusal} />
    </Card>
  )
}
