import { Head, router } from '@inertiajs/react'
import { useState } from 'react'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { EmailVerificationBanner } from '~/components/dashboard/EmailVerificationBanner'
import { EmailChangeForm } from '~/components/dashboard/employee/profile/identity/EmailChangeForm'
import OnboardingFlow from '~/components/onboarding/OnboardingFlow'
import { Modal } from '~/components/ui/Modal'
import { candidatProfileUpdatePayload } from '~/helpers/candidat_profile_payload'
import { useAuth } from '~/hooks/use_auth'
import { useRefusal } from '~/hooks/use_refusal'
import { EmployeeData } from '~/types/employee'

interface CandidatOnboardingProps {
  employee: EmployeeData
  /** Nouvelle adresse e-mail en attente de confirmation par lien. */
  pendingEmail: string | null
}

/**
 * Onboarding du candidat. Le serveur redirige vers l'espace candidat une fois la
 * fiche enregistrée ; un envoi refusé laisse la saisie en place et explique pourquoi (#226).
 * Le profil est fermé jusque-là : une adresse mal saisie à l'inscription se corrige ici,
 * dans une modale qui garde l'étape et la saisie en cours (#236).
 */
export default function CandidatOnboarding({ employee, pendingEmail }: CandidatOnboardingProps) {
  const { user } = useAuth()
  const [isEditingEmail, setIsEditingEmail] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState(false)
  const { refusal, whenAccepted } = useRefusal()

  const handleComplete = (updated: unknown) => {
    setErrors({})
    setIsSaving(true)
    router.put(
      '/dashboard/candidat/onboarding',
      candidatProfileUpdatePayload(updated as any) as any,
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
        <EmailVerificationBanner
          pendingEmail={pendingEmail}
          onEditEmail={() => setIsEditingEmail(true)}
        />
        {user && (
          <Modal
            open={isEditingEmail}
            onClose={() => setIsEditingEmail(false)}
            title="Corriger mon adresse e-mail"
          >
            <EmailChangeForm currentEmail={user.email} pendingEmail={pendingEmail} />
          </Modal>
        )}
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
