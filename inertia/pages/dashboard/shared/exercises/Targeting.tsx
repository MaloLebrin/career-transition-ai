import { Head, router } from '@inertiajs/react'
import { useEffect } from 'react'
import 'react-datepicker/dist/react-datepicker.css'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { ExerciseSaveOverlay } from '~/components/exercises/ExerciseSaveOverlay'
import { ExerciseSession } from '~/components/exercises/ExerciseSession'
import TargetingTool from '~/components/exercises/TargetingTool'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'
import { EXERCISE_SLUGS } from '~/config/exercises'
import { useExercises } from '~/hooks/use_exercises'
import { useAuth } from '~/hooks/use_auth'
import { useEmployee } from '~/hooks/use_employee'
import type { Employee } from '~/types/employee'
import { ExerciseType, type ExerciseDraft } from '~/types'

interface TargetingExerciseProps {
  employeeId?: string
  /** Fiche du candidat (côté conseiller) : nécessaire pour enregistrer (#170). */
  employee?: Employee | null
  initialDraftsByType?: Record<string, ExerciseDraft | null>
}

export default function TargetingExercise({
  employeeId,
  employee,
  initialDraftsByType,
}: TargetingExerciseProps) {
  const { user } = useAuth()
  const targetId = employeeId || user?.id || '1'
  const { employee: selectedEmployee, refreshEmployee } = useEmployee(targetId, employee ?? null)
  const draftsByType = initialDraftsByType ?? {}
  const getInitialDraft = (): ExerciseDraft | null => {
    const slug = EXERCISE_SLUGS[ExerciseType.TARGETING]
    return slug ? (draftsByType[slug] ?? null) : null
  }
  const isCandidat = !employeeId
  const exercisesBasePath = isCandidat
    ? '/dashboard/candidat/exercises'
    : `/dashboard/conseiller/employees/${employeeId}/exercises`
  const backHref = isCandidat
    ? '/dashboard/candidat'
    : `/dashboard/conseiller/employees/${employeeId}`

  const { isAnalyzing, isSavingDraft, saveResult, saveDraft } = useExercises({
    employee: selectedEmployee,
    basePath: exercisesBasePath,
    onComplete: async () => {
      await refreshEmployee()
      router.visit(backHref)
    },
  })

  useEffect(() => {
    if (!user) router.visit('/auth/login')
  }, [user])

  if (!user) {
    return (
      <DashboardLayout selectedEmployeeId={employeeId || null} hideSidebar>
        <div className="flex justify-center items-center min-h-[200px]">
          <div className="w-8 h-8 border-2 border-brand-sage border-t-transparent rounded-full animate-spin" />
        </div>
      </DashboardLayout>
    )
  }

  return (
    <>
      <Head title="Exercice Ciblage" />
      <DashboardLayout selectedEmployeeId={employeeId || null} hideSidebar>
        <div className="animate-fadeIn max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-10">
            <AppLink href={backHref}>
              <Button variant="ghost" size="sm">
                ← Retour
              </Button>
            </AppLink>
            {isSavingDraft && (
              <div className="flex items-center space-x-2 text-muted">
                <div className="w-3 h-3 border-2 border-hairline-strong border-t-transparent rounded-full animate-spin" />
                <span className="text-[10px] font-black uppercase tracking-widest italic">
                  Sauvegarde auto...
                </span>
              </div>
            )}
          </div>
          <ExerciseSaveOverlay open={isAnalyzing} />
          <div className="w-full">
            <ExerciseSession
              initialDraft={getInitialDraft()}
              saveDraft={(data, options) => saveDraft(ExerciseType.TARGETING, data, options)}
              saveResult={(data, duration) => saveResult(ExerciseType.TARGETING, data, duration)}
            >
              {(tool) => (
                <TargetingTool
                  {...tool}
                  employeeProfile={
                    selectedEmployee
                      ? {
                          skills: selectedEmployee.skills.map((s) => s.name),
                          targetRole: selectedEmployee.targetRole || '',
                        }
                      : undefined
                  }
                />
              )}
            </ExerciseSession>
          </div>
        </div>
      </DashboardLayout>
    </>
  )
}
