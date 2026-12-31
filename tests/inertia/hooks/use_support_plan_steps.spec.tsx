import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { useSupportPlanSteps } from '../../../inertia/hooks/use_support_plan_steps'
import type { SupportPlanStep } from '../../../inertia/types'
import { resetInertiaMock, routerSpies, setInertiaOutcome } from '../support/inertia_mock'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../support/inertia_mock')
  return inertiaMock()
})

const step = (overrides: Partial<SupportPlanStep> = {}) =>
  ({ id: 7, completed: false, isLocked: false, ...overrides }) as SupportPlanStep

describe('useSupportPlanSteps', () => {
  beforeEach(() => resetInertiaMock())

  test('éditeur : ouverture en création, en édition, puis fermeture', () => {
    const { result } = renderHook(() => useSupportPlanSteps('5'))
    expect(result.current.isEditorOpen).toBe(false)

    act(() => result.current.openCreate())
    expect(result.current.isEditorOpen).toBe(true)
    expect(result.current.editingStep).toBeUndefined()

    act(() => result.current.openEdit(step()))
    expect(result.current.editingStep?.id).toBe(7)

    act(() => result.current.closeEditor())
    expect(result.current.isEditorOpen).toBe(false)
    expect(result.current.editingStep).toBeUndefined()
  })

  test('verrou : lock pour une étape ouverte, unlock pour une étape verrouillée', () => {
    const { result } = renderHook(() => useSupportPlanSteps('5'))

    result.current.toggleLock(step({ isLocked: false }))
    expect(routerSpies.post).toHaveBeenLastCalledWith(
      '/dashboard/conseiller/employees/5/steps/7/lock',
      {},
      { preserveScroll: true }
    )

    result.current.toggleLock(step({ isLocked: true }))
    expect(routerSpies.post).toHaveBeenLastCalledWith(
      '/dashboard/conseiller/employees/5/steps/7/unlock',
      {},
      { preserveScroll: true }
    )
  })

  test('validation manuelle : complete pour une étape à faire, reopen sinon (#219)', () => {
    const { result } = renderHook(() => useSupportPlanSteps('5'))
    const url = '/dashboard/conseiller/employees/5/steps/7'

    result.current.toggleCompleted(step({ completed: false }))
    expect(routerSpies.post).toHaveBeenLastCalledWith(
      `${url}/complete`,
      {},
      { preserveScroll: true }
    )
    result.current.toggleCompleted(step({ completed: true }))
    expect(routerSpies.post).toHaveBeenLastCalledWith(`${url}/reopen`, {}, { preserveScroll: true })
  })

  test('suppression : confirmation puis DELETE, fermée au succès', () => {
    setInertiaOutcome('success')
    const { result } = renderHook(() => useSupportPlanSteps('5'))

    act(() => result.current.askDelete(step()))
    expect(result.current.isConfirmingDelete).toBe(true)

    act(() => result.current.confirmDelete())
    expect(routerSpies.delete).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/5/steps/7',
      expect.objectContaining({ preserveScroll: true })
    )
    expect(result.current.isConfirmingDelete).toBe(false)
  })

  test('confirmer sans étape choisie ou annuler : aucune requête', () => {
    const { result } = renderHook(() => useSupportPlanSteps('5'))
    act(() => result.current.confirmDelete())
    expect(routerSpies.delete).not.toHaveBeenCalled()

    act(() => result.current.askDelete(step()))
    act(() => result.current.cancelDelete())
    expect(result.current.isConfirmingDelete).toBe(false)
    expect(routerSpies.delete).not.toHaveBeenCalled()
  })

  test('statut du rendez-vous : direct, sauf l’annulation qui se confirme (#237)', () => {
    setInertiaOutcome('success')
    const { result } = renderHook(() => useSupportPlanSteps('5'))
    const url = '/dashboard/conseiller/employees/5/steps/7/appointment-status'

    act(() => void result.current.changeAppointmentStatus(step(), 'completed'))
    expect(routerSpies.put).toHaveBeenLastCalledWith(
      url,
      { status: 'completed' },
      { preserveScroll: true }
    )

    act(() => void result.current.changeAppointmentStatus(step(), 'cancelled'))
    expect(routerSpies.put).toHaveBeenCalledTimes(1)
    expect(result.current.cancellingStep?.id).toBe(7)
    act(() => result.current.keepAppointment())
    act(() => result.current.confirmCancelAppointment())
    expect(routerSpies.put).toHaveBeenCalledTimes(1)

    act(() => void result.current.changeAppointmentStatus(step(), 'cancelled'))
    act(() => result.current.confirmCancelAppointment())
    expect(routerSpies.put).toHaveBeenLastCalledWith(
      url,
      { status: 'cancelled' },
      expect.objectContaining({ preserveScroll: true })
    )
    expect(result.current.cancellingStep).toBeNull()
  })
})
