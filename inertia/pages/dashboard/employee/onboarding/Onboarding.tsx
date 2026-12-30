import { Head, router } from '@inertiajs/react'
import { useState } from 'react'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import OnboardingFlow from '~/components/onboarding/OnboardingFlow'
import { candidatProfileUpdatePayload } from '~/helpers/candidat_profile_payload'
import { useRefusal } from '~/hooks/use_refusal'
import { EmployeeData } from '~/types/employee'

/**
 * Onboarding du candidat. Le serveur redirige vers l'espace candidat une fois la
 * fiche enregistrée ; un envoi refusé laisse la saisie en place et explique pourquoi (#226).
 */
export default function CandidatOnboarding({ employee }: { employee: EmployeeData }) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState(false)
  const { refusal, whenAccepted } = useRefusal()

  const handleComplete = (updated: unknown) => {
    setErrors({})
    setIsSaving(true)
    router.put(
      '/dashboard/candidat/onboarding',
      { ...candidatProfileUpdatePayload(updated as any), onboarded: true } as any,
      {
        preserveScroll: true,
        preserveState: true,
        ...whenAccepted(() => {}),
        onError: (received) => setErrors({ ...received }),
        onFinish: () => setIsSaving(false),
      }
    )
  }

  return (
    <>
      <Head title="Onboarding" />
      <DashboardLayout>
        <OnboardingFlow
          employee={employee as any}
          onComplete={handleComplete}
          errors={errors}
          refusal={refusal}
          isSaving={isSaving}
        />
      </DashboardLayout>
    </>
  )
}
