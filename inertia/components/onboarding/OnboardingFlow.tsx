import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import React, { useCallback, useState } from 'react'
import { OnBoardingStep1 } from '~/components/onboarding/steps/OnBoardingStep1'
import { OnBoardingStep2 } from '~/components/onboarding/steps/OnBoardingStep2'
import { Employee } from '../../types'
import ProfilePage from '../profile/ProfilePage'
import Card from '../ui/Card'

interface Props {
  employee: Employee
  onComplete: (updatedEmployee: Employee) => void
  /** Erreurs de validation du dernier envoi (clés du serveur). */
  errors?: Record<string, string>
  /** Refus sans champ du dernier envoi. */
  refusal?: string | null
  isSaving?: boolean
}

const OnboardingFlow: React.FC<Props> = ({ employee, onComplete, errors, refusal, isSaving }) => {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [isImported, setIsImported] = useState(false)

  // Added missing organizationId to match Omit<Employee, ...> type requirements
  const [formData, setFormData] = useState<
    Omit<Employee, 'id' | 'status' | 'onboarded' | 'exercises' | 'plan'>
  >({
    organizationId: employee.organizationId,
    name: employee.name,
    email: employee.email,
    currentRole: employee.currentRole ?? '',
    targetRole: employee.targetRole ?? '',
    // Déjà enregistrées par une première tentative refusée : ne pas les effacer (#214).
    skills: employee.skills ?? [],
    summary: employee.summary ?? '',
    experiences: employee.experiences ?? [],
    educations: employee.educations ?? [],
  })

  const handleFinalize = useCallback(
    (updated: Employee) => {
      onComplete({
        ...updated,
        onboarded: true,
        status: EMPLOYEES_STATUS.ACTIVE,
      } as any)
    },
    [onComplete]
  )

  return (
    <div className="min-h-[80vh] flex items-center justify-center animate-fadeIn">
      <Card className="w-full max-w-4xl overflow-hidden p-0 border-brand-navy/5">
        <div className="h-2 bg-brand-navy/5 w-full">
          <div
            className="h-full bg-brand-sage transition-all duration-700"
            style={{ width: `${(step / 3) * 100}%` }}
          ></div>
        </div>

        <div className="p-10 md:p-14">
          {step === 1 && <OnBoardingStep1 employee={employee} onNext={() => setStep(2)} />}

          {step === 2 && (
            <OnBoardingStep2
              setFormData={setFormData}
              onNext={(imported) => {
                setIsImported(imported)
                setStep(3)
              }}
            />
          )}

          {step === 3 && (
            <ProfilePage
              employee={{ ...employee, ...formData } as any}
              onSave={(updated) => handleFinalize(updated)}
              onBack={(draft) => {
                setFormData(draft as any)
                setStep(2)
              }}
              errors={errors}
              refusal={refusal}
              isSaving={isSaving}
              isImported={isImported}
            />
          )}
        </div>
      </Card>
    </div>
  )
}

export default OnboardingFlow
