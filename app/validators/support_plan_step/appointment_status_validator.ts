import vine from '@vinejs/vine'
import { appointmentStatusValues } from '#shared/constants/appointment'

export const appointmentStatusValidator = vine.create(
  vine.object({ status: vine.enum(appointmentStatusValues) })
)
