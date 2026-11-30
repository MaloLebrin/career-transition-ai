import vine from '@vinejs/vine'
import { isoDateString } from '#validators/iso_date_rule'
import { exerciceResultTypesValues } from '#models/exercise_result'
import { appointmentStatusValues } from '#shared/constants/appointment'

export const updateStepValidator = vine.create(
  vine.object({
    title: vine.string().trim().maxLength(255).nullable().optional(),
    description: vine.string().trim().nullable().optional(),
    instructions: vine.string().trim().nullable().optional(),
    dueDate: isoDateString().nullable().optional(),
    scheduledAt: isoDateString().nullable().optional(),
    endedAt: isoDateString().nullable().optional(),
    status: vine.enum(appointmentStatusValues).optional(),
    locationOrLink: vine.string().maxLength(512).nullable().optional(),
    associatedExercises: vine.array(vine.enum(exerciceResultTypesValues)).distinct().optional(),
    sortOrder: vine.number().optional(),
    isLocked: vine.boolean().optional(),
    completed: vine.boolean().optional(),
    notes: vine.string().nullable().optional(),
  })
)
