import { nextStepNumber } from '#shared/helpers/support_plan'
import type { AdvisorAssignment } from '#shared/types/employee/advisor'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import { Head } from '@inertiajs/react'
import { useMemo } from 'react'
import { AdvisorAssignmentCard } from '~/components/dashboard/advisor/employees/detail/AdvisorAssignmentCard'
import { AdvisorNotesField } from '~/components/dashboard/advisor/employees/detail/AdvisorNotesField'
import { CancelAppointmentModal } from '~/components/dashboard/advisor/employees/detail/CancelAppointmentModal'
import { EmployeeDetailHeader } from '~/components/dashboard/advisor/employees/detail/EmployeeDetailHeader'
import { EmployeeSkillsCard } from '~/components/dashboard/advisor/employees/detail/EmployeeSkillsCard'
import { EmployeeStatusCard } from '~/components/dashboard/advisor/employees/detail/EmployeeStatusCard'
import { SupportPlanRoadmap } from '~/components/dashboard/advisor/employees/detail/SupportPlanRoadmap'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import NotesSection from '~/components/dashboard/NotesSection'
import { StepEditorModal } from '~/components/modals/StepEditorModal'
import ConfirmModal from '~/components/ui/ConfirmModal'
import { useSupportPlanSteps } from '~/hooks/use_support_plan_steps'
import type { ExerciseType } from '~/types'
import type { Employee } from '~/types/employee'
import type { Note } from '~/types/note'

interface EmployeeDetailProps {
  employeeId: string
  employee: Employee
  notes?: Note[]
  /** `null` : l'utilisateur ne décide pas du conseiller (#230). */
  advisorAssignment?: AdvisorAssignment | null
  /** Actions du plan acceptées par le serveur pour ce membre d'équipe (#218). */
  canManagePlan?: boolean
  /** Accès d'un particulier aux exercices, `null` pour un candidat de cabinet (#218). */
  exerciseAccess?: ExerciseAccess | null
}

export default function DashboardEmployeeDetail({
  employeeId,
  employee: selectedEmployee,
  notes = [],
  advisorAssignment = null,
  canManagePlan = true,
  exerciseAccess = null,
}: EmployeeDetailProps) {
  const steps = useSupportPlanSteps(employeeId)

  const completedExercises = useMemo(() => {
    return selectedEmployee?.exercises.map((e) => e.type.toLowerCase() as ExerciseType) ?? []
  }, [selectedEmployee])

  if (!selectedEmployee) {
    return (
      <>
        <Head title="Candidat" />
        <DashboardLayout selectedEmployeeId={employeeId}>
          <div className="flex items-center justify-center min-h-[200px]">
            <div className="w-8 h-8 border-2 border-brand-sage border-t-transparent rounded-full animate-spin" />
          </div>
        </DashboardLayout>
      </>
    )
  }

  return (
    <>
      <Head title={selectedEmployee.name} />
      <DashboardLayout selectedEmployeeId={employeeId}>
        <div className="space-y-8 animate-fadeIn">
          <EmployeeDetailHeader employeeId={employeeId} employee={selectedEmployee} />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 space-y-8">
              <AdvisorNotesField
                employeeId={employeeId}
                defaultValue={selectedEmployee.advisorNotes}
              />
              <SupportPlanRoadmap
                employeeId={employeeId}
                plan={selectedEmployee.plan}
                results={selectedEmployee.exercises}
                canManage={canManagePlan}
                exerciseAccess={exerciseAccess}
                onAddStep={steps.openCreate}
                onToggleLock={steps.toggleLock}
                onToggleCompleted={steps.toggleCompleted}
                onChangeAppointmentStatus={steps.changeAppointmentStatus}
                onEditStep={steps.openEdit}
                onDeleteStep={steps.askDelete}
              />
            </div>
            <div className="lg:col-span-4 space-y-8">
              <EmployeeStatusCard
                employeeId={employeeId}
                status={selectedEmployee.status}
                onboarded={selectedEmployee.onboarded}
              />
              {advisorAssignment && (
                <AdvisorAssignmentCard employeeId={employeeId} assignment={advisorAssignment} />
              )}
              <EmployeeSkillsCard skills={selectedEmployee.skills} />

              <NotesSection
                employeeId={selectedEmployee.id}
                context="general"
                title="Notes de suivi"
                isAdvisor={true}
                initialNotes={notes}
              />
            </div>
          </div>
        </div>

        {steps.isEditorOpen && (
          <StepEditorModal
            employeeId={selectedEmployee.id}
            step={steps.editingStep}
            stepNumber={steps.editingStep ? undefined : nextStepNumber(selectedEmployee.plan)}
            onClose={steps.closeEditor}
            completedExercises={completedExercises}
            exerciseAccess={exerciseAccess}
          />
        )}

        <CancelAppointmentModal
          step={steps.cancellingStep}
          isLoading={steps.isCancelling}
          refusal={steps.cancelRefusal}
          onConfirm={steps.confirmCancelAppointment}
          onClose={steps.keepAppointment}
        />

        <ConfirmModal
          isOpen={steps.isConfirmingDelete}
          title="Supprimer l'étape"
          description="Êtes-vous sûr de vouloir supprimer cette étape de la feuille de route ? Cette action est irréversible."
          confirmLabel="Supprimer"
          cancelLabel="Annuler"
          onConfirm={steps.confirmDelete}
          onCancel={steps.cancelDelete}
          variant="danger"
        />
      </DashboardLayout>
    </>
  )
}
