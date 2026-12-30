import { router } from '@inertiajs/react'
import { useCallback, useState } from 'react'
import type { SupportPlanStep } from '../types'

const stepsPath = (employeeId: string) => `/dashboard/conseiller/employees/${employeeId}/steps`

/**
 * Feuille de route d'un candidat côté conseiller : éditeur d'étape (ajout ou
 * modification), suppression confirmée, verrouillage et validation. Les mutations passent
 * par le routeur Inertia (`preserveScroll`).
 */
export function useSupportPlanSteps(employeeId: string) {
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [editingStep, setEditingStep] = useState<SupportPlanStep | undefined>(undefined)
  const [deletingStepId, setDeletingStepId] = useState<number | null>(null)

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
    askDelete,
    cancelDelete,
    confirmDelete,
  }
}
