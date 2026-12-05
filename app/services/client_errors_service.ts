import { reportError } from '#services/error_tracking_service'
import { SENTRY_TAG_MAX_LENGTH } from '#shared/constants/error_tracking'
import { scrubUrl, scrubUrlsInText } from '#shared/helpers/error_tracking/scrub_url'
import type {
  ClientErrorContext,
  ClientErrorPayload,
} from '#shared/types/error_tracking/client_error'

/**
 * Erreurs de rendu React remontées par le navigateur (#178). Passe par
 * `reportError` comme les erreurs serveur : aucun SDK ni DSN dans le bundle.
 *
 * RGPD : l'utilisateur vient de la session (id seulement), jamais du corps ;
 * URL, message et stack perdent leurs jetons et leur query string. Le filtrage
 * `Sec-Fetch-Site` est fait en amont, avant les limiteurs
 * (`#middleware/client_error_beacon_middleware`).
 */
export class ClientErrorsService {
  /** Transmet le rapport au suivi des erreurs. */
  report(payload: ClientErrorPayload, context: ClientErrorContext): void {
    const url = scrubUrl(payload.url)

    const error = new Error(scrubUrlsInText(payload.message || payload.name))
    error.name = payload.name
    error.stack = payload.stack ? scrubUrlsInText(payload.stack) : undefined

    reportError(error, {
      userId: context.userId,
      // Sentry perd un tag de plus de 200 caractères : URL complète dans `extra`.
      tags: { source: 'browser', url: url.slice(0, SENTRY_TAG_MAX_LENGTH) },
      extra: {
        url,
        ...(payload.componentStack
          ? { componentStack: scrubUrlsInText(payload.componentStack) }
          : {}),
      },
    })
  }
}
