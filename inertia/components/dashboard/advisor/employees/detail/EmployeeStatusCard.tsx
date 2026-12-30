import {
  EMPLOYEE_STATUS_TRANSLATIONS,
  EMPLOYEE_TRACKING_STATUSES,
  EMPLOYEES_STATUS,
  employeeStatusPath,
  type EmployeeStatus,
} from '#shared/constants/employee'
import { canChangeTrackingStatus } from '#shared/helpers/employee/tracking_status'
import { router } from '@inertiajs/react'
import { useState } from 'react'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import SelectField from '~/components/ui/SelectField'
import { useRefusal } from '~/hooks/use_refusal'

interface EmployeeStatusCardProps {
  employeeId: string
  status: EmployeeStatus
  onboarded: boolean
}

const OPTIONS = EMPLOYEE_TRACKING_STATUSES.map((value) => ({
  value,
  label: EMPLOYEE_STATUS_TRANSLATIONS[value],
}))

/** Statut de suivi de la fiche : actif, en pause ou terminé (#228). */
export function EmployeeStatusCard({ employeeId, status, onboarded }: EmployeeStatusCardProps) {
  /** `null` : rien de choisi, le statut enregistré s'affiche (même changé ailleurs). */
  const [choice, setChoice] = useState<EmployeeStatus | null>(null)
  const [processing, setProcessing] = useState(false)
  const { refusal, whenAccepted } = useRefusal()
  const value = choice ?? status

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setProcessing(true)
    router.put(
      employeeStatusPath(employeeId),
      { status: value },
      {
        preserveScroll: true,
        ...whenAccepted(() => setChoice(null)),
        onFinish: () => setProcessing(false),
      }
    )
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-bold text-ink">Statut du suivi</h2>
      {canChangeTrackingStatus({ status, onboarded }) ? (
        <form onSubmit={submit} className="space-y-3">
          <SelectField<EmployeeStatus>
            aria-label="Statut du suivi"
            options={OPTIONS}
            value={value}
            onChange={setChoice}
          />
          <p className="text-sm text-muted">
            Simple repère : le candidat garde son accès et ses notifications. Il voit ce statut sur
            son profil.
          </p>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={value === status || processing}
          >
            Enregistrer le statut
          </Button>
        </form>
      ) : (
        <>
          <p className="text-sm font-medium text-ink">{EMPLOYEE_STATUS_TRANSLATIONS[status]}</p>
          <p className="text-sm text-muted">
            {status === EMPLOYEES_STATUS.ARCHIVED
              ? 'Restaurez la fiche pour changer son statut.'
              : 'Le statut pourra être changé une fois l’onboarding terminé.'}
          </p>
        </>
      )}
      <RefusalAlert message={refusal} />
    </Card>
  )
}
