import type { AppointmentStatus } from '#shared/constants/appointment'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import { AppointmentCalendarLink } from '~/components/dashboard/steps/AppointmentCalendarLink'
import { AppointmentDate } from '~/components/dashboard/steps/AppointmentDate'
import type { SupportPlanStep } from '~/types'
import { AppointmentStatusActions } from './AppointmentStatusActions'
import { SupportPlanStepActions } from './SupportPlanStepActions'
import { SupportPlanStepCompletion } from './SupportPlanStepCompletion'
import { SupportPlanStepExercises } from './SupportPlanStepExercises'

interface SupportPlanStepCardProps {
  employeeId: string
  step: SupportPlanStep
  hasResults: boolean
  canManage?: boolean
  exerciseAccess?: ExerciseAccess | null
  onToggleLock: (step: SupportPlanStep) => void
  onToggleCompleted: (step: SupportPlanStep) => void
  onChangeAppointmentStatus: (step: SupportPlanStep, status: AppointmentStatus) => void
  onEdit: (step: SupportPlanStep) => void
  onDelete: (step: SupportPlanStep) => void
}

/** Carte d'une étape (RDV) de la feuille de route, côté conseiller. */
export function SupportPlanStepCard({
  employeeId,
  step,
  hasResults,
  canManage = true,
  exerciseAccess = null,
  onToggleLock,
  onToggleCompleted,
  onChangeAppointmentStatus,
  onEdit,
  onDelete,
}: SupportPlanStepCardProps) {
  return (
    <div className="group p-6 rounded-[32px] border border-brand-navy/5 bg-brand-ivory/30 hover:bg-white hover:border-brand-sage/30 hover:shadow-xl transition-all flex flex-col justify-between relative">
      <div className="mb-4">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 mb-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div
              className={`whitespace-nowrap px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-widest ${
                step.completed ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
              }`}
            >
              {step.completed ? 'Validée' : 'À faire'}
            </div>
            {step.isLocked && (
              <div className="px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-widest bg-amber-100 text-amber-600 flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                  />
                </svg>
                Verrouillée
              </div>
            )}
          </div>
          {canManage && (
            <SupportPlanStepActions
              step={step}
              onToggleLock={onToggleLock}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          )}
        </div>
        <h4 className="font-bold text-brand-navy text-lg group-hover:text-brand-sage mt-2">
          RDV {(step.sortOrder ?? 0) + 1}
        </h4>
        {step.scheduledAt && (
          <p className="text-sm text-brand-terracotta font-medium mt-1">
            <AppointmentDate scheduledAt={step.scheduledAt} status={step.status} />
          </p>
        )}
        {step.instructions && (
          <p className="text-sm text-brand-navy/60 mt-1 line-clamp-2">{step.instructions}</p>
        )}
        <div className="mt-3 empty:hidden space-y-3">
          <AppointmentCalendarLink
            stepHref={`/dashboard/conseiller/employees/${employeeId}/steps/${step.id}`}
            name={`RDV ${(step.sortOrder ?? 0) + 1}`}
            scheduledAt={step.scheduledAt}
            status={step.status}
          />
          {canManage && (
            <>
              <AppointmentStatusActions step={step} onChange={onChangeAppointmentStatus} />
              <SupportPlanStepCompletion step={step} onToggleCompleted={onToggleCompleted} />
            </>
          )}
        </div>
      </div>
      <SupportPlanStepExercises
        employeeId={employeeId}
        step={step}
        hasResults={hasResults}
        exerciseAccess={exerciseAccess}
      />
    </div>
  )
}
