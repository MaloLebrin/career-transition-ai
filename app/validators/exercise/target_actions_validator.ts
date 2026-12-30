import { TARGET_ACTION_LIMITS } from '#shared/helpers/exercise/target_actions'
import { isoDateString } from '#validators/iso_date_rule'
import vine from '@vinejs/vine'

/** Liste complète des actions d'une cible du ciblage (#236). */
export const targetActionsValidator = vine.create({
  target: vine.string().maxLength(TARGET_ACTION_LIMITS.TARGET_KEY_LENGTH),
  actions: vine
    .array(
      vine.object({
        id: vine.string().trim().minLength(1).maxLength(TARGET_ACTION_LIMITS.ID_LENGTH),
        label: vine.string().trim().minLength(1).maxLength(TARGET_ACTION_LIMITS.LABEL_LENGTH),
        dueDate: isoDateString().nullable(),
        done: vine.boolean(),
      })
    )
    .maxLength(TARGET_ACTION_LIMITS.PER_TARGET)
    .distinct('id'),
})
