import { EMPLOYEE_TRACKING_STATUSES } from '#shared/constants/employee'
import vine from '@vinejs/vine'

/** Statut de suivi (#228) : ni `archived` ni `onboarding`, qui ont leurs propres actions. */
export const updateEmployeeStatusValidator = vine.create({
  status: vine.enum(EMPLOYEE_TRACKING_STATUSES),
})
