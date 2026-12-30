import { Head, router } from '@inertiajs/react'
import 'react-datepicker/dist/react-datepicker.css'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import CircleOfControlTool from '~/components/exercises/CircleOfControlTool'
import { ExerciseSaveOverlay } from '~/components/exercises/ExerciseSaveOverlay'
import { ExerciseSession } from '~/components/exercises/ExerciseSession'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'
import { EXERCISE_SLUGS } from '~/config/exercises'
import { useExercises } from '~/hooks/use_exercises'
import { useAuth } from '~/hooks/use_auth'
import { useEmployee } from '~/hooks/use_employee'
import type { Employee } from '~/types/employee'
import { ExerciseType, type ExerciseDraft } from '~/types'

interface CircleOfControlExerciseProps {
  employeeId?: string
  /** Fiche du candidat (côté conseiller) : nécessaire pour enregistrer (#170). */
  employee?: Employee | null
  initialDraftsByType?: Record<string, ExerciseDraft | null>
}

export default function CircleOfControlExercise({
  employeeId,
  employee,
  initialDraftsByType,
}: CircleOfControlExerciseProps) {
  const { user } = useAuth()
  const targetId = employeeId || user?.id || '1'
  const { employee: selectedEmployee, refreshEmployee } = useEmployee(targetId, employee ?? null)
  const draftsByType = initialDraftsByType ?? {}
  const getInitialDraft = (): ExerciseDraft | null => {
    const slug = EXERCISE_SLUGS[ExerciseType.CIRCLE_OF_CONTROL]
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

  return (
    <>
      <Head title="Exercice Cercle de contrôle" />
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
              saveDraft={(data, options) =>
                saveDraft(ExerciseType.CIRCLE_OF_CONTROL, data, options)
              }
              saveResult={(data, duration) =>
                saveResult(ExerciseType.CIRCLE_OF_CONTROL, data, duration)
              }
            >
              {(tool) => <CircleOfControlTool {...tool} />}
            </ExerciseSession>
          </div>
        </div>
      </DashboardLayout>
    </>
  )
}
