import { Head, router } from '@inertiajs/react'
import { useEffect } from 'react'
import 'react-datepicker/dist/react-datepicker.css'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { ExerciseSaveOverlay } from '~/components/exercises/ExerciseSaveOverlay'
import TargetingTool from '~/components/exercises/TargetingTool'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'
import { useExercises } from '~/hooks/use_exercises'
import { useAuth } from '~/hooks/use_auth'
import { useEmployee } from '~/hooks/use_employee'
import type { Employee } from '~/types/employee'
import { ExerciseType } from '~/types'

interface TargetingExerciseProps {
  employeeId?: string
  /** Fiche du candidat (côté conseiller) : nécessaire pour enregistrer (#170). */
  employee?: Employee | null
  initialDraftsByType?: Record<string, unknown>
}

export default function TargetingExercise({ employeeId, employee }: TargetingExerciseProps) {
  const { user } = useAuth()
  const targetId = employeeId || user?.id || '1'
  const { employee: selectedEmployee, refreshEmployee } = useEmployee(targetId, employee ?? null)
  const isCandidat = !employeeId
  const exercisesBasePath = isCandidat
    ? '/dashboard/candidat/exercises'
    : `/dashboard/conseiller/employees/${employeeId}/exercises`
  const backHref = isCandidat
    ? '/dashboard/candidat'
    : `/dashboard/conseiller/employees/${employeeId}`

  const { isAnalyzing, saveResult } = useExercises({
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
          </div>
          <ExerciseSaveOverlay open={isAnalyzing} />
          <div className="w-full">
            <TargetingTool
              onSave={(data, duration) => saveResult(ExerciseType.TARGETING, data, duration)}
              employeeProfile={
                selectedEmployee
                  ? {
                      skills: selectedEmployee.skills.map((s) => s.name),
                      targetRole: selectedEmployee.targetRole || '',
                    }
                  : undefined
              }
            />
          </div>
        </div>
      </DashboardLayout>
    </>
  )
}
