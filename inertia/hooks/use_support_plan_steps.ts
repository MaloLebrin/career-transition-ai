import { APPOINTMENTS_STATUSES, type AppointmentStatus } from '#shared/constants/appointment'
import { router } from '@inertiajs/react'
import { useCallback, useState } from 'react'
import type { SupportPlanStep } from '../types'
import { useRefusal } from './use_refusal'

const stepsPath = (employeeId: string) => `/dashboard/conseiller/employees/${employeeId}/steps`

/**
 * Feuille de route d'un candidat côté conseiller : éditeur d'étape (ajout ou
 * modification), suppression confirmée, verrouillage, validation et statut du
 * rendez-vous (annulation confirmée, #237). Les mutations passent par le routeur Inertia (`preserveScroll`).
 */
export function useSupportPlanSteps(employeeId: string) {
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [editingStep, setEditingStep] = useState<SupportPlanStep | undefined>(undefined)
  const [deletingStepId, setDeletingStepId] = useState<number | null>(null)
  const [cancellingStep, setCancellingStep] = useState<SupportPlanStep | null>(null)
  const [isCancelling, setIsCancelling] = useState(false)
  const { refusal, clearRefusal, whenAccepted } = useRefusal()

  const openCreate = useCallback(() => setIsEditorOpen(true), [])

  const openEdit = useCallback((step: SupportPlanStep) => {
    setEditingStep(step)
    setIsEditorOpen(true)
  }, [])

  const closeEditor = useCallback(() => {
    setIsEditorOpen(false)
    setEditingStep(undefined)
  }, [])

  const toggleLock = useCallback(
    (step: SupportPlanStep) => {
      const action = step.isLocked ? 'unlock' : 'lock'
      router.post(`${stepsPath(employeeId)}/${step.id}/${action}`, {}, { preserveScroll: true })
    },
    [employeeId]
  )

  /** Étape sans exercice seulement : le serveur refuse les autres (#219). */
  const toggleCompleted = useCallback(
    (step: SupportPlanStep) => {
      const action = step.completed ? 'reopen' : 'complete'
      router.post(`${stepsPath(employeeId)}/${step.id}/${action}`, {}, { preserveScroll: true })
    },
    [employeeId]
  )

  const putAppointmentStatus = useCallback(
    (stepId: number, status: AppointmentStatus, options = {}) =>
      router.put(
        `${stepsPath(employeeId)}/${stepId}/appointment-status`,
        { status },
        { preserveScroll: true, ...options }
      ),
    [employeeId]
  )

  /** Une annulation prévient le candidat : elle se confirme, les autres statuts non. */
  const changeAppointmentStatus = useCallback(
    (step: SupportPlanStep, status: AppointmentStatus) => {
      if (status !== APPOINTMENTS_STATUSES.CANCELLED) return putAppointmentStatus(step.id, status)
      clearRefusal()
      setCancellingStep(step)
    },
    [putAppointmentStatus, clearRefusal]
  )

  const keepAppointment = useCallback(() => setCancellingStep(null), [])

  const confirmCancelAppointment = useCallback(() => {
    if (!cancellingStep) return
    setIsCancelling(true)
    putAppointmentStatus(cancellingStep.id, APPOINTMENTS_STATUSES.CANCELLED, {
      ...whenAccepted(() => setCancellingStep(null)),
      onFinish: () => setIsCancelling(false),
    })
  }, [cancellingStep, putAppointmentStatus, whenAccepted])

  const askDelete = useCallback((step: SupportPlanStep) => setDeletingStepId(step.id), [])

  const cancelDelete = useCallback(() => setDeletingStepId(null), [])

  const confirmDelete = useCallback(() => {
    if (!deletingStepId) return
    router.delete(`${stepsPath(employeeId)}/${deletingStepId}`, {
      preserveScroll: true,
      onSuccess: () => setDeletingStepId(null),
    })
  }, [deletingStepId, employeeId])

  return {
    isEditorOpen,
    editingStep,
    isConfirmingDelete: deletingStepId !== null,
    openCreate,
    openEdit,
    closeEditor,
    toggleLock,
    toggleCompleted,
    cancellingStep,
    isCancelling,
    cancelRefusal: refusal,
    changeAppointmentStatus,
    keepAppointment,
    confirmCancelAppointment,
    askDelete,
    cancelDelete,
    confirmDelete,
  }
}
