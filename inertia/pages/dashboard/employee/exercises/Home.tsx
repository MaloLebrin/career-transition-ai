import { Head, router } from '@inertiajs/react'
import { Lock } from 'lucide-react'
import type { ExerciseLockReason } from '#shared/constants/b2c'
import { candidateExerciseResultPath, latestExerciseAnalysis } from '#shared/helpers/exercises'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import type { ExerciseAnalysisView } from '#shared/types/exercise/analysis'
import 'react-datepicker/dist/react-datepicker.css'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { QualitativeAnalysisStatusNotice } from '~/components/dashboard/exercises/QualitativeAnalysisStatusNotice'
import { ResultsLockedCard } from '~/components/dashboard/b2c/ResultsLockedCard'
import ExerciseQualitativeAnalysisCard from '~/components/dashboard/steps/ExerciseQualitativeAnalysisCard'
import CircleOfControlTool from '~/components/exercises/CircleOfControlTool'
import DISCTool from '~/components/exercises/DISCTool'
import ExerciseProgressBadge from '~/components/exercises/ExerciseProgressBadge'
import { ExerciseSaveOverlay } from '~/components/exercises/ExerciseSaveOverlay'
import { ExerciseSession } from '~/components/exercises/ExerciseSession'
import LifeCurveTool from '~/components/exercises/LifeCurveTool'
import MotivationTool from '~/components/exercises/MotivationTool'
import PersonalityTool from '~/components/exercises/PersonalityTool'
import SkillMappingTool from '~/components/exercises/SkillMappingTool'
import TargetingTool from '~/components/exercises/TargetingTool'
import ValuesTool from '~/components/exercises/ValuesTool'
import AppLink from '~/components/ui/AppLink'
import Button, { buttonClassName } from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import { EXERCISE_SLUGS } from '~/config/exercises'
import { useExercises } from '~/hooks/use_exercises'
import { useEmployee } from '~/hooks/use_employee'
import { ExerciseType, type ExerciseDraft } from '~/types'
import type { Employee } from '~/types/employee'
import type { Skill } from '~/types/skill'

interface CandidatExerciseProps {
  type: string
  /** Employé courant (props Inertia) — requis pour enregistrer brouillon / résultat (useEmployee ne fetch plus en client). */
  employee?: Employee | null
  initialDraftsByType?: Record<string, ExerciseDraft | null>
  accessGranted?: boolean
  blockedMessage?: string
  /** Motif du verrou (#100) : `plan` (B2B) ou `payment` (B2C, forfait). */
  lockedReason?: ExerciseLockReason
  exerciseAccess?: ExerciseAccess
  exerciseProgressPercent?: number
  /** État de l'analyse IA quand elle n'est pas affichée (#225). */
  analysis?: ExerciseAnalysisView | null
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

export default function CandidatExercise({
  type,
  employee: employeeFromPage,
  initialDraftsByType,
  accessGranted = true,
  blockedMessage,
  lockedReason = 'plan',
  exerciseAccess: _exerciseAccess,
  exerciseProgressPercent = 0,
  analysis: analysisState,
}: CandidatExerciseProps) {
  const { employee: selectedEmployee, refreshEmployee } = useEmployee(
    employeeFromPage?.id ?? null,
    employeeFromPage ?? null
  )

  const draftsByType = initialDraftsByType ?? {}
  const getInitialDraft = (exerciseType: ExerciseType): ExerciseDraft | null => {
    const slug = EXERCISE_SLUGS[exerciseType]
    return slug ? (draftsByType[slug] ?? null) : null
  }

  const { isAnalyzing, isSavingDraft, saveResult, saveDraft } = useExercises({
    employee: selectedEmployee,
    basePath: '/dashboard/candidat/exercises',
    onComplete: async () => {
      await refreshEmployee()
      router.visit(candidateExerciseResultPath(type))
    },
  })

  const exerciseType = EXERCISE_TYPES[type.toUpperCase()] ?? null

  // Les anciennes notifications « analyse prête » ouvrent encore cette page (#236).
  const analysis = latestExerciseAnalysis(selectedEmployee?.exercises ?? [], type)

  if (accessGranted === false) {
    const paymentLock = lockedReason === 'payment'
    return (
      <>
        <Head title={`Exercice ${type}`} />
        <DashboardLayout hideSidebar>
          <div className="w-full animate-fade-in">
            <div className="mb-10 flex items-center justify-between">
              <AppLink
                href="/dashboard/candidat"
                className={buttonClassName({ variant: 'ghost', size: 'sm' })}
              >
                ← Retour
              </AppLink>
            </div>

            {paymentLock ? (
              <ResultsLockedCard
                title="Cet exercice est inclus dans le forfait"
                description={
                  blockedMessage ??
                  'Cet exercice fait partie du forfait. Débloquez vos résultats pour y accéder.'
                }
              />
            ) : (
              <Card
                variant="flat"
                padding="md"
                className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-start"
                role="status"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-ink"
                  aria-hidden="true"
                >
                  <Lock className="h-5 w-5" />
                </span>
                <div className="space-y-2">
                  <h2 className="text-title-md text-ink">Accès verrouillé</h2>
                  <p className="text-sm text-ink-soft">
                    {blockedMessage ??
                      'Cette étape est verrouillée. Contactez votre conseiller pour la débloquer.'}
                  </p>
                </div>
              </Card>
            )}
          </div>
        </DashboardLayout>
      </>
    )
  }

  if (!exerciseType) return null

  return (
    <>
      <Head title={`Exercice ${type}`} />
      <DashboardLayout hideSidebar>
        <div className="animate-fadeIn w-full max-w-6xl mx-auto">
          <div className="flex justify-between items-center mb-10">
            <AppLink href="/dashboard/candidat">
              <Button variant="ghost" size="sm">
                ← Retour
              </Button>
            </AppLink>
            <div className="flex items-center gap-4">
              <ExerciseProgressBadge value={exerciseProgressPercent} />
              {isSavingDraft && (
                <div className="flex items-center space-x-2 text-slate-400">
                  <div className="w-3 h-3 border-2 border-slate-300 border-t-transparent rounded-full animate-spin" />
                  <span className="text-[10px] font-black uppercase tracking-widest italic">
                    Sauvegarde auto...
                  </span>
                </div>
              )}
            </div>
          </div>
          <ExerciseSaveOverlay open={isAnalyzing} />
          {analysis && (
            <div className="mb-8">
              <ExerciseQualitativeAnalysisCard markdown={analysis} />
            </div>
          )}
          <QualitativeAnalysisStatusNotice
            analysis={analysisState}
            retryUrl={`/dashboard/candidat/exercises/${type}/analysis/retry`}
            only={['employee', 'analysis']}
            exhaustedHint="Terminez de nouveau l’exercice pour demander une nouvelle analyse."
            className="mb-8"
          />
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
                            skills: selectedEmployee.skills.map((s: Skill) => s.name),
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
