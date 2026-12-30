import { Head, router } from '@inertiajs/react'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import OnboardingFlow from '~/components/onboarding/OnboardingFlow'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import { candidatProfileUpdatePayload } from '~/helpers/candidat_profile_payload'
import { useRefusal } from '~/hooks/use_refusal'
import { EmployeeData } from '~/types/employee'

export default function CandidatOnboarding({ employee }: { employee: EmployeeData }) {
  const { refusal, whenAccepted } = useRefusal()

  return (
    <>
      <Head title="Onboarding" />
      <DashboardLayout>
        {refusal && (
          <div className="mb-6">
            <RefusalAlert message={refusal} />
          </div>
        )}
        <OnboardingFlow
          employee={employee as any}
          onComplete={(updated) => {
            router.put(
              '/dashboard/candidat/onboarding',
              candidatProfileUpdatePayload(updated as any) as any,
              // Refus (plus de licence, #214) : on reste ici, saisie et motif affichés.
              whenAccepted(() => router.visit('/dashboard/candidat'))
            )
          }}
        />
      </DashboardLayout>
    </>
  )
}
