import { CLIENT_ERROR_LIMITS } from '#shared/constants/error_tracking'
import vine from '@vinejs/vine'

/**
 * Rapport d'erreur navigateur (#178) : champs bornés, rien d'autre n'est
 * conservé. `message` est facultatif : `new Error()` a un message vide, que le
 * bodyparser convertit en `null` (`convertEmptyStringsToNull`).
 */
export const clientErrorValidator = vine.create(
  vine.object({
    name: vine.string().trim().minLength(1).maxLength(CLIENT_ERROR_LIMITS.name),
    message: vine.string().maxLength(CLIENT_ERROR_LIMITS.message).optional(),
    stack: vine.string().maxLength(CLIENT_ERROR_LIMITS.stack).optional(),
    componentStack: vine.string().maxLength(CLIENT_ERROR_LIMITS.componentStack).optional(),
    url: vine.string().trim().minLength(1).maxLength(CLIENT_ERROR_LIMITS.url),
  })
)
