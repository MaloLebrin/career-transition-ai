import { Head, router } from '@inertiajs/react'
import 'react-datepicker/dist/react-datepicker.css'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import CircleOfControlTool from '~/components/exercises/CircleOfControlTool'
import DISCTool from '~/components/exercises/DISCTool'
import { ExerciseSaveOverlay } from '~/components/exercises/ExerciseSaveOverlay'
import { ExerciseSession } from '~/components/exercises/ExerciseSession'
import LifeCurveTool from '~/components/exercises/LifeCurveTool'
import MotivationTool from '~/components/exercises/MotivationTool'
import PersonalityTool from '~/components/exercises/PersonalityTool'
import SkillMappingTool from '~/components/exercises/SkillMappingTool'
import TargetingTool from '~/components/exercises/TargetingTool'
import ValuesTool from '~/components/exercises/ValuesTool'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'
import { EXERCISE_SLUGS } from '~/config/exercises'
import { useExercises } from '~/hooks/use_exercises'
import { useEmployee } from '~/hooks/use_employee'
import { ExerciseType, type ExerciseDraft } from '~/types'
import type { Employee } from '~/types/employee'

interface ConseillerExerciseProps {
  type: string
  employeeId: string
  employee: Employee
  initialDraftsByType?: Record<string, ExerciseDraft | null>
}

const EXERCISE_TYPES: Record<string, ExerciseType> = {
  MOTIVATION: ExerciseType.MOTIVATION,
  VALUES: ExerciseType.VALUES,
  PERSONALITY: ExerciseType.PERSONALITY,
  LIFE_CURVE: ExerciseType.LIFE_CURVE,
  TARGETING: ExerciseType.TARGETING,
  DISC: ExerciseType.DISC,
  SKILL_MAPPING: ExerciseType.SKILL_MAPPING,
  CIRCLE_OF_CONTROL: ExerciseType.CIRCLE_OF_CONTROL,
}

export default function ConseillerExercise({
  type,
  employeeId,
  employee,
  initialDraftsByType,
}: ConseillerExerciseProps) {
  const { employee: selectedEmployee, refreshEmployee } = useEmployee(employeeId, employee)

  const draftsByType = initialDraftsByType ?? {}
  const getInitialDraft = (exerciseType: ExerciseType): ExerciseDraft | null => {
    const slug = EXERCISE_SLUGS[exerciseType]
    return slug ? (draftsByType[slug] ?? null) : null
  }

  const backHref = `/dashboard/conseiller/employees/${employeeId}`
  const exercisesBasePath = `${backHref}/exercises`

  const { isAnalyzing, isSavingDraft, saveResult, saveDraft } = useExercises({
    employee: selectedEmployee,
    basePath: exercisesBasePath,
    onComplete: async () => {
      await refreshEmployee()
      router.visit(backHref)
    },
  })

  const exerciseType = EXERCISE_TYPES[type.toUpperCase()] ?? null

  return (
    <>
      <Head title={`Exercice ${type}`} />
      <DashboardLayout selectedEmployeeId={employeeId} hideSidebar>
        <div className="animate-fadeIn max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-10">
            <AppLink href={backHref}>
              <Button variant="ghost" size="sm">
                ← Retour
              </Button>
            </AppLink>
            {isSavingDraft && (
              <div className="flex items-center space-x-2 text-slate-400">
                <div className="w-3 h-3 border-2 border-slate-300 border-t-transparent rounded-full animate-spin" />
                <span className="text-[10px] font-black uppercase tracking-widest italic">
                  Sauvegarde auto...
                </span>
              </div>
            )}
          </div>
          <ExerciseSaveOverlay open={isAnalyzing} />
          <div className="w-full">
            {exerciseType === ExerciseType.MOTIVATION && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.MOTIVATION)}
                saveDraft={(data, options) => saveDraft(ExerciseType.MOTIVATION, data, options)}
                saveResult={(data, duration) => saveResult(ExerciseType.MOTIVATION, data, duration)}
              >
                {(tool) => <MotivationTool {...tool} />}
              </ExerciseSession>
            )}
            {exerciseType === ExerciseType.VALUES && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.VALUES)}
                saveDraft={(data, options) => saveDraft(ExerciseType.VALUES, data, options)}
                saveResult={(data, duration) => saveResult(ExerciseType.VALUES, data, duration)}
              >
                {(tool) => <ValuesTool {...tool} />}
              </ExerciseSession>
            )}
            {exerciseType === ExerciseType.LIFE_CURVE && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.LIFE_CURVE)}
                saveDraft={(data, options) => saveDraft(ExerciseType.LIFE_CURVE, data, options)}
                saveResult={(data, duration) => saveResult(ExerciseType.LIFE_CURVE, data, duration)}
              >
                {(tool) => <LifeCurveTool {...tool} />}
              </ExerciseSession>
            )}
            {exerciseType === ExerciseType.PERSONALITY && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.PERSONALITY)}
                saveDraft={(data, options) => saveDraft(ExerciseType.PERSONALITY, data, options)}
                saveResult={(data, duration) =>
                  saveResult(ExerciseType.PERSONALITY, data, duration)
                }
              >
                {(tool) => <PersonalityTool {...tool} />}
              </ExerciseSession>
            )}
            {exerciseType === ExerciseType.TARGETING && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.TARGETING)}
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
            )}
            {exerciseType === ExerciseType.DISC && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.DISC)}
                saveDraft={(data, options) => saveDraft(ExerciseType.DISC, data, options)}
                saveResult={(data, duration) => saveResult(ExerciseType.DISC, data, duration)}
              >
                {(tool) => <DISCTool {...tool} />}
              </ExerciseSession>
            )}
            {exerciseType === ExerciseType.SKILL_MAPPING && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.SKILL_MAPPING)}
                saveDraft={(data, options) => saveDraft(ExerciseType.SKILL_MAPPING, data, options)}
                saveResult={(data, duration) =>
                  saveResult(ExerciseType.SKILL_MAPPING, data, duration)
                }
              >
                {(tool) => (
                  <SkillMappingTool {...tool} experiences={selectedEmployee?.experiences || []} />
                )}
              </ExerciseSession>
            )}
            {exerciseType === ExerciseType.CIRCLE_OF_CONTROL && (
              <ExerciseSession
                initialDraft={getInitialDraft(ExerciseType.CIRCLE_OF_CONTROL)}
                saveDraft={(data, options) =>
                  saveDraft(ExerciseType.CIRCLE_OF_CONTROL, data, options)
                }
                saveResult={(data, duration) =>
                  saveResult(ExerciseType.CIRCLE_OF_CONTROL, data, duration)
                }
              >
                {(tool) => <CircleOfControlTool {...tool} />}
              </ExerciseSession>
            )}
          </div>
        </div>
      </DashboardLayout>
    </>
  )
}
